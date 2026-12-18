package tech.wdata.datasource;

import java.util.Locale;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * The statement rules of the read-only query entry. They live here so no caller can bypass them:
 * callers pass text, this class decides. The filter-fragment rules are stricter versions for the
 * WHERE fragments another domain embeds into its own generated statements. Comments and literals
 * leave the text in one scan, so neither can hide a keyword inside the other.
 */
final class SelectRules {
    private static final int MAX_STATEMENT = 20000;
    private static final int MAX_FRAGMENT = 2000;
    private static final Set<String> QUERY_KEYWORDS = Set.of("select", "with");
    private static final Set<String> FORBIDDEN = Set.of("insert", "update", "delete", "merge", "create",
        "alter", "drop", "truncate", "grant", "revoke", "call", "copy", "execute", "exec", "into", "lock", "set");
    private static final Set<String> FRAGMENT_FORBIDDEN;
    static {
        java.util.HashSet<String> both = new java.util.HashSet<>(FORBIDDEN);
        both.addAll(Set.of("union", "intersect", "except", "select", "with", "from", "for"));
        FRAGMENT_FORBIDDEN = Set.copyOf(both);
    }

    private SelectRules() {}

    /**
     * One scan that removes line comments, block comments, string literals and quoted identifiers,
     * so a keyword can hide in neither a comment nor a literal, and a quote inside a comment cannot
     * smuggle the text after it.
     */
    static String stripped(String text) {
        StringBuilder out = new StringBuilder(text.length());
        int i = 0;
        while (i < text.length()) {
            char current = text.charAt(i);
            if (current == '\'' || current == '"') {
                i++;
                while (i < text.length()) {
                    if (text.charAt(i) == current) {
                        if (i + 1 < text.length() && text.charAt(i + 1) == current) i += 2;
                        else { i++; break; }
                    } else i++;
                }
                out.append(' ');
            } else if (current == '-' && i + 1 < text.length() && text.charAt(i + 1) == '-') {
                while (i < text.length() && text.charAt(i) != '\n') i++;
            } else if (current == '/' && i + 1 < text.length() && text.charAt(i + 1) == '*') {
                int end = text.indexOf("*/", i + 2);
                i = end < 0 ? text.length() : end + 2;
                out.append(' ');
            } else {
                out.append(current);
                i++;
            }
        }
        return out.toString();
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

    /**
     * One read-only query statement: after the scan a semicolon may only end the statement, the
     * first keyword is SELECT or WITH, no write keyword appears outside comments and literals, and
     * the statement stays within its length cap. Returns the statement unchanged; any violation is a 400.
     */
    static String requireQueryStatement(String statement) {
        if (statement == null || statement.isBlank() || statement.length() > MAX_STATEMENT) {
            throw invalid("只接受一条只读查询语句");
        }
        String strippedText = stripped(statement);
        String trimmed = strippedText.strip();
        if (trimmed.endsWith(";")) trimmed = trimmed.substring(0, trimmed.length() - 1).stripTrailing();
        if (trimmed.contains(";")) throw invalid("只接受一条只读查询语句");
        String lowered = strippedText.toLowerCase(Locale.ROOT);
        if (forbiddenWord(lowered, FORBIDDEN)) throw invalid("只接受一条只读查询语句");
        String first = firstKeyword(strippedText);
        if (first == null || !QUERY_KEYWORDS.contains(first)) throw invalid("只接受一条只读查询语句");
        return statement.strip();
    }

    /**
     * A WHERE fragment another domain embeds into a generated statement: no semicolon, balanced
     * parentheses, within its length cap, and no keyword that would turn it into a statement,
     * subquery or set operation. Not a statement; the database rejects non-boolean fragments.
     */
    static void requireFilterFragment(String fragment) {
        if (fragment == null || fragment.isBlank() || fragment.length() > MAX_FRAGMENT) {
            throw invalid("过滤条件无效");
        }
        String strippedText = stripped(fragment);
        if (strippedText.contains(";")) throw invalid("过滤条件无效");
        int depth = 0;
        for (int i = 0; i < strippedText.length(); i++) {
            char current = strippedText.charAt(i);
            if (current == '(') depth++;
            else if (current == ')' && --depth < 0) throw invalid("过滤条件无效");
        }
        if (depth != 0) throw invalid("过滤条件无效");
        if (forbiddenWord(strippedText.toLowerCase(Locale.ROOT), FRAGMENT_FORBIDDEN)) {
            throw invalid("过滤条件无效");
        }
    }

    private static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
