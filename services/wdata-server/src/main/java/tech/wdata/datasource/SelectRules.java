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
 * <p>The scan does not try to be a lexer. Wherever PostgreSQL and MySQL/Doris can read the same
 * text differently, the rule refuses the text instead of modelling either reading, so it is never
 * laxer than the database the statement finally runs on:
 *
 * <ul>
 *   <li>a backslash, a dollar sign, a hash mark or a NUL is refused wherever it appears, comments
 *       and literals included: a backslash before a quote extends a literal on Doris and in
 *       PostgreSQL's {@code E''} strings, dollar quotes are a second literal syntax on PostgreSQL,
 *       and {@code #} is a comment on MySQL but an operator on PostgreSQL;</li>
 *   <li>a backtick delimits an identifier the way a double quote does, a doubled delimiter being an
 *       escaped one; a literal, a quoted identifier or a block comment that never closes is refused
 *       rather than swallowed;</li>
 *   <li>{@code --} starts a line comment only when whitespace, a control character or the end of the
 *       text follows it (MySQL's reading; PostgreSQL and Doris 4.1.5 comment at every {@code --});
 *       otherwise it is two minus signs;</li>
 *   <li>a line comment ends at a carriage return as well as a line feed, a block comment ends at its
 *       first {@code *}{@code /} although both engines nest block comments, and the executable
 *       ({@code /*!}) and hint ({@code /*+}) forms are refused.</li>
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

    /** The four characters no reading of the text can make inert, and text that is not valid UTF-16. */
    private static void requireCleanText(String text, String message) {
        for (int i = 0; i < text.length(); i++) {
            char current = text.charAt(i);
            if (current == '\\' || current == '$' || current == '#' || current == '\0') throw invalid(message);
            // An unpaired surrogate becomes a question mark on the way to either driver.
            if (Character.isHighSurrogate(current)) {
                if (i + 1 >= text.length() || !Character.isLowSurrogate(text.charAt(i + 1))) {
                    throw invalid(message);
                }
                i++;
            } else if (Character.isLowSurrogate(current)) {
                throw invalid(message);
            }
        }
    }

    /**
     * One scan that removes line comments, block comments, string literals and quoted identifiers
     * (double quotes and backticks), so a keyword can hide in none of them, and a quote inside a
     * comment cannot smuggle the text after it.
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
                if (i + 2 == length || startsComment(text.charAt(i + 2))) {
                    // The line end stays in the text: it separates the comment from what follows.
                    i += 2;
                    while (i < length && !endsLine(text.charAt(i))) i++;
                } else {
                    out.append(current);
                    i++;
                }
            } else if (current == '/' && i + 1 < length && text.charAt(i + 1) == '*') {
                if (i + 2 < length && (text.charAt(i + 2) == '!' || text.charAt(i + 2) == '+')) {
                    throw invalid(message);
                }
                int end = text.indexOf("*/", i + 2);
                if (end < 0) throw invalid(message);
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

    /** MySQL reads {@code --} as a comment only before whitespace or a control character; PostgreSQL and Doris always do. */
    private static boolean startsComment(char next) {
        return next <= ' ' || next == 0x7f;
    }

    /** Both engines end a line comment at a line feed or a carriage return; the others are treated alike to stay strict. */
    private static boolean endsLine(char current) {
        return current == '\n' || current == '\r' || current == '\u0085' || current == '\u2028' || current == '\u2029';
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
