package tech.wdata.datasource;

import java.util.ArrayList;
import java.util.List;

/**
 * A text value as an operand of a statement that goes through the read-only query entry. This is
 * the one way a generated statement carries a literal: the value's quotes are doubled, and each of
 * the characters the entry refuses outright — a backslash, a dollar sign, a hash mark — is built
 * when the statement runs, with {@code CHR(n)} on PostgreSQL and {@code CHAR(n)} on Doris. The
 * statement text therefore never contains them, while the value the database compares is the
 * caller's text, unchanged.
 *
 * <p>Identifiers do not go through here: they keep their dialect's quoting (backticks on Doris,
 * double quotes on PostgreSQL) and must come from metadata discovery. A user-entered filter
 * fragment is not a literal either; the entry's fragment rules apply to it as they are.
 */
public final class SqlLiterals {
    public static final String POSTGRESQL = "PostgreSQL";
    public static final String DORIS = "Doris";

    private SqlLiterals() {}

    /**
     * The value as one operand: a plain literal when it has none of the refused characters, otherwise
     * a concatenation of literals and character functions. The dialect is {@link #POSTGRESQL} or
     * {@link #DORIS}.
     */
    public static String text(String dialect, String value) {
        if (value == null) throw new IllegalArgumentException("value is required");
        boolean postgresql = POSTGRESQL.equals(dialect);
        if (!postgresql && !DORIS.equals(dialect)) {
            throw new IllegalArgumentException("unsupported dialect: " + dialect);
        }
        List<String> parts = new ArrayList<>();
        StringBuilder run = new StringBuilder();
        for (int i = 0; i < value.length(); i++) {
            char current = value.charAt(i);
            if (current == '\\' || current == '$' || current == '#') {
                if (run.length() > 0) {
                    parts.add("'" + run + "'");
                    run.setLength(0);
                }
                parts.add((postgresql ? "CHR(" : "CHAR(") + (int) current + ")");
            } else {
                if (current == '\'') run.append('\'');
                run.append(current);
            }
        }
        if (run.length() > 0 || parts.isEmpty()) parts.add("'" + run + "'");
        if (parts.size() == 1) return parts.get(0);
        return postgresql ? "(" + String.join(" || ", parts) + ")" : "CONCAT(" + String.join(", ", parts) + ")";
    }
}
