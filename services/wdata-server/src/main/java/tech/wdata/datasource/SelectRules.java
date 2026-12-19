package tech.wdata.datasource;

import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * The statement rules of the read-only query entry. They live here so no caller can bypass them:
 * callers pass text, this class decides. The filter-fragment rules are stricter versions for the
 * WHERE fragments another domain embeds into its own generated statements.
 *
 * <p>The safety argument is that the scan and the target engine are always in the same state: the
 * text the engine treats as a comment, a literal or a quoted identifier is exactly the text the scan
 * ignores, so nothing the engine executes is hidden from the keyword checks. A quote inside what
 * only one of them reads as a comment would put them into different states, and the text after the
 * engine's comment would run unchecked. So the scan may be stricter than an engine only where that
 * cannot separate the two; wherever PostgreSQL and MySQL/Doris could read the same text differently,
 * the text is refused instead of the strictest reading being picked.
 *
 * <ul>
 *   <li>a backslash, a dollar sign or a hash mark is refused wherever it appears, comments and
 *       literals included: a backslash before a quote extends a literal on Doris and in PostgreSQL's
 *       {@code E''} strings, dollar quotes are a second literal syntax on PostgreSQL, and {@code #}
 *       is a comment on MySQL but an operator on PostgreSQL;</li>
 *   <li>NUL, every other control character below U+0020 but TAB, LF and CR, DEL, U+0085, U+2028 and
 *       U+2029 are refused wherever they appear: no engine's reading of them as the end of a comment
 *       is relied on, and a carriage return is allowed only as the first half of a CRLF pair, because
 *       both engines also end a line comment at a lone one;</li>
 *   <li>{@code --} always starts a line comment, on both engines, whatever follows it, and the comment
 *       ends at the line feed (or at the CRLF pair);</li>
 *   <li>{@code /*} always starts a block comment that ends at its first {@code *}{@code /}; both
 *       engines nest block comments, so a {@code /*} inside one is refused, as are the executable
 *       ({@code /*!}) and hint ({@code /*+}) forms;</li>
 *   <li>a backtick delimits an identifier the way a double quote does, a doubled delimiter being an
 *       escaped one (PostgreSQL reads a backtick as an operator character no operator uses, so there
 *       such a statement fails before anything runs); a literal, a quoted identifier or a block
 *       comment that never closes is refused rather than swallowed.</li>
 * </ul>
 */
final class SelectRules {
    private static final String STATEMENT_MESSAGE = "只接受一条只读查询语句";
    private static final String FRAGMENT_MESSAGE = "过滤条件无效";
    private static final int MAX_STATEMENT = 20000;
    private static final int MAX_FRAGMENT = 2000;
    private static final Set<String> QUERY_KEYWORDS = Set.of("select", "with");

    /**
     * Whole words refused outside comments, literals and quoted identifiers: the write keywords, and
     * the functions with side effects that a plain SELECT can call on either dialect. The functions
     * are a denylist, not a sandbox: the entry does not constrain any other function, and what a query
     * can do is bounded by the registered account's privileges, the read-only transaction on
     * PostgreSQL and the statement timeout.
     */
    private static final Set<String> FORBIDDEN = Set.of(
        "insert", "update", "delete", "merge", "create", "alter", "drop", "truncate", "grant", "revoke",
        "call", "copy", "execute", "exec", "into", "lock", "set", "for",
        // PostgreSQL
        "pg_terminate_backend", "pg_cancel_backend", "pg_reload_conf", "pg_notify",
        "pg_advisory_lock", "pg_advisory_xact_lock", "pg_try_advisory_lock", "pg_try_advisory_xact_lock",
        "pg_advisory_unlock", "pg_advisory_unlock_all", "pg_sleep", "set_config",
        "lo_import", "lo_export", "pg_read_file", "pg_read_binary_file", "pg_ls_dir",
        "dblink", "dblink_exec",
        // MySQL / Doris
        "sleep", "get_lock", "release_lock", "load_file", "benchmark");
    private static final Set<String> FRAGMENT_FORBIDDEN;

    static {
        java.util.HashSet<String> both = new java.util.HashSet<>(FORBIDDEN);
        both.addAll(Set.of("union", "intersect", "except", "select", "with", "from"));
        FRAGMENT_FORBIDDEN = Set.copyOf(both);
    }

    private SelectRules() {}

    /**
     * One read-only query statement: after the scan a semicolon may only end the statement, the
     * first keyword is SELECT or WITH, no refused word appears outside comments and literals, and
     * the statement stays within its length cap. Returns the statement unchanged; any violation is a 400.
     */
    static String requireQueryStatement(String statement) {
        if (statement == null || statement.isBlank() || statement.length() > MAX_STATEMENT) {
            throw invalid(STATEMENT_MESSAGE);
        }
        requireCleanText(statement, STATEMENT_MESSAGE);
        String strippedText = stripped(statement, STATEMENT_MESSAGE);
        String trimmed = strippedText.strip();
        if (trimmed.endsWith(";")) trimmed = trimmed.substring(0, trimmed.length() - 1).stripTrailing();
        if (trimmed.contains(";")) throw invalid(STATEMENT_MESSAGE);
        String lowered = strippedText.toLowerCase(Locale.ROOT);
        if (forbiddenWord(lowered, FORBIDDEN)) throw invalid(STATEMENT_MESSAGE);
        String first = firstKeyword(strippedText);
        if (first == null || !QUERY_KEYWORDS.contains(first)) throw invalid(STATEMENT_MESSAGE);
        return statement.strip();
    }

    /**
     * A WHERE fragment another domain embeds into a generated statement: no semicolon, balanced
     * parentheses, within its length cap, and no keyword that would turn it into a statement,
     * subquery or set operation. Not a statement; the database rejects non-boolean fragments.
     */
    static void requireFilterFragment(String fragment) {
        if (fragment == null || fragment.isBlank() || fragment.length() > MAX_FRAGMENT) {
            throw invalid(FRAGMENT_MESSAGE);
        }
        requireCleanText(fragment, FRAGMENT_MESSAGE);
        String strippedText = stripped(fragment, FRAGMENT_MESSAGE);
        if (strippedText.contains(";")) throw invalid(FRAGMENT_MESSAGE);
        int depth = 0;
        for (int i = 0; i < strippedText.length(); i++) {
            char current = strippedText.charAt(i);
            if (current == '(') depth++;
            else if (current == ')' && --depth < 0) throw invalid(FRAGMENT_MESSAGE);
        }
        if (depth != 0) throw invalid(FRAGMENT_MESSAGE);
        if (forbiddenWord(strippedText.toLowerCase(Locale.ROOT), FRAGMENT_FORBIDDEN)) {
            throw invalid(FRAGMENT_MESSAGE);
        }
    }

    /**
     * The scan the two rules share, on its own: what is left of the text once comments, literals
     * and quoted identifiers are removed. Package-private so a test can compare it with the engines'
     * reading; any text the scan refuses is a 400 here too.
     */
    static String scan(String text) {
        requireCleanText(text, STATEMENT_MESSAGE);
        return stripped(text, STATEMENT_MESSAGE);
    }

    /**
     * The characters no reading of the text can make inert, and text that is not valid UTF-16. A
     * carriage return survives only as the first half of a CRLF pair.
     */
    private static void requireCleanText(String text, String message) {
        int length = text.length();
        for (int i = 0; i < length; i++) {
            char current = text.charAt(i);
            if (current == '\\' || current == '$' || current == '#' || isRefusedCharacter(current)) {
                throw invalid(message);
            }
            if (current == '\r' && (i + 1 >= length || text.charAt(i + 1) != '\n')) throw invalid(message);
            // An unpaired surrogate becomes a question mark on the way to either driver.
            if (Character.isHighSurrogate(current)) {
                if (i + 1 >= length || !Character.isLowSurrogate(text.charAt(i + 1))) {
                    throw invalid(message);
                }
                i++;
            } else if (Character.isLowSurrogate(current)) {
                throw invalid(message);
            }
        }
    }

    /**
     * NUL and the other control characters but TAB, LF and CR, DEL, and the Unicode line and paragraph
     * separators: the engines' readings of them as the end of a comment are not relied on.
     */
    private static boolean isRefusedCharacter(char current) {
        return (current < 0x20 && current != '\t' && current != '\n' && current != '\r')
            || current == 0x7f || current == '\u0085' || current == '\u2028' || current == '\u2029';
    }

    /**
     * One scan that removes line comments, block comments, string literals and quoted identifiers
     * (double quotes and backticks), each starting and ending where the target engines start and end
     * it, so neither a quote inside a comment nor a comment inside a literal can move what follows
     * out of the keyword checks.
     */
    private static String stripped(String text, String message) {
        StringBuilder out = new StringBuilder(text.length());
        int length = text.length();
        int i = 0;
        while (i < length) {
            char current = text.charAt(i);
            if (current == '\'' || current == '"' || current == '`') {
                int end = quotedEnd(text, i);
                if (end < 0) throw invalid(message);
                out.append(' ');
                i = end;
            } else if (current == '-' && i + 1 < length && text.charAt(i + 1) == '-') {
                // The line end stays in the text: it separates the comment from what follows.
                i += 2;
                while (i < length && text.charAt(i) != '\n' && text.charAt(i) != '\r') i++;
            } else if (current == '/' && i + 1 < length && text.charAt(i + 1) == '*') {
                if (i + 2 < length && (text.charAt(i + 2) == '!' || text.charAt(i + 2) == '+')) {
                    throw invalid(message);
                }
                int end = text.indexOf("*/", i + 2);
                if (end < 0) throw invalid(message);
                int nested = text.indexOf("/*", i + 2);
                if (nested >= 0 && nested < end) throw invalid(message);
                out.append(' ');
                i = end + 2;
            } else {
                out.append(current);
                i++;
            }
        }
        return out.toString();
    }

    /** The index after the closing delimiter, a doubled delimiter being an escaped one; -1 when it never closes. */
    private static int quotedEnd(String text, int start) {
        char delimiter = text.charAt(start);
        int i = start + 1;
        while (i < text.length()) {
            if (text.charAt(i) == delimiter) {
                if (i + 1 < text.length() && text.charAt(i + 1) == delimiter) i += 2;
                else return i + 1;
            } else {
                i++;
            }
        }
        return -1;
    }

    private static boolean forbiddenWord(String lowered, Set<String> words) {
        int i = 0;
        while (i < lowered.length()) {
            if (isWordChar(lowered.charAt(i))) {
                int start = i;
                while (i < lowered.length() && isWordChar(lowered.charAt(i))) i++;
                if (words.contains(lowered.substring(start, i))) return true;
            } else i++;
        }
        return false;
    }

    private static boolean isWordChar(char current) {
        return Character.isLetter(current) || Character.isDigit(current) || current == '_';
    }

    /** The first keyword of the stripped statement; leading parentheses do not change it. */
    private static String firstKeyword(String strippedText) {
        int i = 0;
        while (i < strippedText.length()
            && (Character.isWhitespace(strippedText.charAt(i)) || strippedText.charAt(i) == '(')) i++;
        int start = i;
        while (i < strippedText.length() && isWordChar(strippedText.charAt(i))) i++;
        return start == i ? null : strippedText.substring(start, i).toLowerCase(Locale.ROOT);
    }

    private static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
