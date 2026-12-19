package tech.wdata.quality;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.web.server.ResponseStatusException;

import static tech.wdata.quality.QualitySupport.bad;

/**
 * The seven rule types, keyed as qData's front-end registry keys them. One place knows each type's
 * form (its validation), and its condition in each dialect. A condition is built only from
 * identifiers that discovery confirmed and from values the validation accepted.
 *
 * <p>Null semantics follow qData: a rule that ignores null values counts a null as passing, a rule
 * that does not counts it as an error. The range and enum rules compare, and a null compared is
 * neither, so they never count a null as an error.
 */
final class QualityRules {
    /** qData's registry keys, in the wizard's order. */
    static final List<String> TYPES = List.of("DECIMAL_PRECISION_VALIDATION", "CHARACTER_VALIDATION",
        "LENGTH_VALIDATION", "NUMERIC_RANGE_VALIDATION", "ENUM_VALIDATION", "GROUP_FIELD_COMPLETENESS",
        "TIME_ORDER_VALIDATION");
    static final String POSTGRESQL = "PostgreSQL";
    static final String DORIS = "Doris";
    private static final Set<String> SUPPORTED = Set.copyOf(TYPES);
    private static final Set<String> DIALECTS = Set.of(POSTGRESQL, DORIS);
    /** qData's character classes: 1 digits, 2 letters, 3 whitespace, 4 punctuation. */
    private static final Map<String, String> CHARACTER_CLASSES = Map.of("1", "0-9", "2", "a-zA-Z", "3", "\\s",
        "4", "[:punct:]");
    private static final Set<String> COMPARISONS = Set.of("=", "<>", "!=", "<", ">", "<=", ">=");
    private static final int MAX_COLUMNS = 20;
    private static final int MAX_VALUES = 1000;
    private static final int MAX_CONDITIONS = 20;
    private static final int MAX_PATTERN = 500;
    private static final int MAX_LENGTH = 100_000;

    private QualityRules() {}

    static boolean supported(String type) {
        return type != null && SUPPORTED.contains(type);
    }

    /** Whether the type has qData's「忽略空值」switch. */
    static boolean hasIgnoreNull(String type) {
        return "DECIMAL_PRECISION_VALIDATION".equals(type) || "CHARACTER_VALIDATION".equals(type)
            || "LENGTH_VALIDATION".equals(type) || "TIME_ORDER_VALIDATION".equals(type);
    }

    /** Whether the type checks exactly one column; the group and time-order rules check several. */
    static boolean singleColumn(String type) {
        return !List.of("GROUP_FIELD_COMPLETENESS", "TIME_ORDER_VALIDATION").contains(type);
    }

    /**
     * Refuses, with 400「评测规则无效」, a form that does not fit its type: how many columns the type
     * checks, its required fields, their ranges and their consistency.
     */
    static void validate(String type, List<String> columns, Map<String, Object> rule) {
        if (!supported(type) || rule == null || columns == null || columns.isEmpty() || columns.size() > MAX_COLUMNS
            || columns.stream().anyMatch(name -> name == null || name.isBlank())
            || new LinkedHashSet<>(columns).size() != columns.size()) {
            throw invalid();
        }
        switch (type) {
            case "DECIMAL_PRECISION_VALIDATION" -> {
                oneColumn(columns);
                requireInteger(rule, "scale", 0, 30);
                flag(rule, "skipInteger");
                flag(rule, "ignoreNullValue");
            }
            case "CHARACTER_VALIDATION" -> {
                oneColumn(columns);
                if (flag(rule, "useRegexFlag")) {
                    if (text(rule, "regex", MAX_PATTERN).isEmpty()) throw invalid();
                } else {
                    List<String> classes = texts(rule, "allowedChars", CHARACTER_CLASSES.size());
                    if (classes.isEmpty() || !CHARACTER_CLASSES.keySet().containsAll(classes)) throw invalid();
                }
                flag(rule, "ignoreNullValue");
            }
            case "LENGTH_VALIDATION" -> {
                oneColumn(columns);
                Integer min = optionalInteger(rule, "minLength", 0, MAX_LENGTH);
                Integer max = optionalInteger(rule, "maxLength", 0, MAX_LENGTH);
                if (min == null && max == null) throw invalid();
                if (min != null && max != null && min > max) throw invalid();
                flag(rule, "ignoreNullValue");
            }
            case "NUMERIC_RANGE_VALIDATION" -> {
                oneColumn(columns);
                BigDecimal min = optionalDecimal(rule, "minValue");
                BigDecimal max = optionalDecimal(rule, "maxValue");
                if (min == null && max == null) throw invalid();
                if (min != null && max != null && min.compareTo(max) > 0) throw invalid();
                flag(rule, "includeBoundary");
            }
            case "ENUM_VALIDATION" -> {
                oneColumn(columns);
                if (texts(rule, "validValues", MAX_VALUES).isEmpty()) throw invalid();
                flag(rule, "ignoreCase");
            }
            case "GROUP_FIELD_COMPLETENESS" -> strategy(rule);
            case "TIME_ORDER_VALIDATION" -> {
                List<Map<String, Object>> conditions = conditions(rule);
                if (conditions.isEmpty() || conditions.size() > MAX_CONDITIONS) throw invalid();
                for (Map<String, Object> condition : conditions) {
                    if (!COMPARISONS.contains(text(condition, "operator", 2))
                        || !columns.contains(text(condition, "leftField", 255))
                        || !columns.contains(text(condition, "rightField", 255))) {
                        throw invalid();
                    }
                }
                flag(rule, "ignoreNullValue");
            }
            default -> throw invalid();
        }
    }

    /** The condition a row satisfies to pass the rule, null-safe per the form's「忽略空值」. */
    static String validCondition(String dialect, String type, List<String> columns, List<String> quotedColumns,
        Map<String, Object> rule) {
        requireDialect(dialect);
        requireQuoted(columns, quotedColumns);
        return switch (type) {
            case "TIME_ORDER_VALIDATION" -> join(conditions(rule), " AND ", condition -> {
                String[] sides = sides(condition, columns, quotedColumns);
                return ignoresNull(rule)
                    ? "(" + sides[0] + " IS NULL OR " + sides[1] + " IS NULL OR " + compare(sides, condition) + ")"
                    : compare(sides, condition);
            });
            case "DECIMAL_PRECISION_VALIDATION", "CHARACTER_VALIDATION", "LENGTH_VALIDATION" -> {
                String pass = passFragment(dialect, type, quotedColumns, rule);
                yield ignoresNull(rule) ? "(" + quotedColumns.get(0) + " IS NULL OR " + pass + ")" : pass;
            }
            default -> passFragment(dialect, type, quotedColumns, rule);
        };
    }

    /** The condition a row satisfies when it fails the rule: the negation, with the same null semantics. */
    static String errorCondition(String dialect, String type, List<String> columns, List<String> quotedColumns,
        Map<String, Object> rule) {
        requireDialect(dialect);
        requireQuoted(columns, quotedColumns);
        return switch (type) {
            case "TIME_ORDER_VALIDATION" -> join(conditions(rule), " OR ", condition -> {
                String[] sides = sides(condition, columns, quotedColumns);
                return ignoresNull(rule)
                    ? "(NOT (" + compare(sides, condition) + "))"
                    : "(" + sides[0] + " IS NULL OR " + sides[1] + " IS NULL OR NOT ("
                        + compare(sides, condition) + "))";
            });
            case "DECIMAL_PRECISION_VALIDATION", "CHARACTER_VALIDATION", "LENGTH_VALIDATION" -> {
                String pass = passFragment(dialect, type, quotedColumns, rule);
                yield ignoresNull(rule) ? "NOT (" + pass + ")"
                    : "(" + quotedColumns.get(0) + " IS NULL OR NOT (" + pass + "))";
            }
            default -> "NOT (" + passFragment(dialect, type, quotedColumns, rule) + ")";
        };
    }

    /** The count statement: total rows and failing rows of the object's table under the filter. */
    static String countStatement(String quotedTable, String errorCondition, String filter) {
        return "SELECT COUNT(*) AS wdata_total, SUM(CASE WHEN " + errorCondition + " THEN 1 ELSE 0 END) "
            + "AS wdata_problems FROM " + quotedTable + (filter == null ? "" : " WHERE (" + filter + ")");
    }

    /** The detail statement: the failing rows. */
    static String failingStatement(String quotedTable, String errorCondition, String filter) {
        return "SELECT * FROM " + quotedTable + " WHERE (" + errorCondition + ")"
            + (filter == null ? "" : " AND (" + filter + ")");
    }

    /** The spot-check statement for sound rows: the rows that pass the rule. */
    static String passingStatement(String quotedTable, String validCondition, String filter) {
        return "SELECT * FROM " + quotedTable + " WHERE (" + validCondition + ")"
            + (filter == null ? "" : " AND (" + filter + ")");
    }

    /** Quotes an identifier discovery confirmed, the way its dialect writes it. */
    static String quote(String dialect, String identifier) {
        requireDialect(dialect);
        return POSTGRESQL.equals(dialect)
            ? '"' + identifier.replace("\"", "\"\"") + '"'
            : '`' + identifier.replace("`", "``") + '`';
    }

    /**
     * A string literal, built by the datasource domain's one literal builder: the value's quotes are
     * doubled, and a backslash, a dollar sign or a hash mark is built when the statement runs, because
     * the read-only query entry refuses those characters in the statement text. The pattern or value
     * the database compares is the rule's text, unchanged.
     */
    static String literal(String dialect, String value) {
        requireDialect(dialect);
        return tech.wdata.datasource.SqlLiterals.text(dialect, value);
    }

    /** The rule's own condition for the single-column types and the group rule, before null handling. */
    private static String passFragment(String dialect, String type, List<String> quotedColumns,
        Map<String, Object> rule) {
        String column = quotedColumns.get(0);
        String text = asText(dialect, column);
        boolean pg = POSTGRESQL.equals(dialect);
        return switch (type) {
            case "DECIMAL_PRECISION_VALIDATION" -> {
                String point = literal(dialect, ".");
                String dot = pg ? "POSITION(" + point + " IN " + text + ")" : "INSTR(" + text + ", " + point + ")";
                String exact = "(LENGTH(" + text + ") - " + dot + " = " + requireInteger(rule, "scale", 0, 30)
                    + " AND " + dot + " > 0)";
                yield flag(rule, "skipInteger") ? "(" + dot + " = 0 OR " + exact + ")" : exact;
            }
            case "CHARACTER_VALIDATION" -> {
                String pattern = flag(rule, "useRegexFlag") ? text(rule, "regex", MAX_PATTERN)
                    : characterPattern(texts(rule, "allowedChars", CHARACTER_CLASSES.size()));
                yield pg ? "(" + text + " ~ " + literal(dialect, pattern) + ")"
                    : "REGEXP(" + text + ", " + literal(dialect, pattern) + ")";
            }
            case "LENGTH_VALIDATION" -> {
                Integer min = optionalInteger(rule, "minLength", 0, MAX_LENGTH);
                Integer max = optionalInteger(rule, "maxLength", 0, MAX_LENGTH);
                List<String> parts = new ArrayList<>();
                if (min != null) parts.add("LENGTH(" + text + ") >= " + min);
                if (max != null) parts.add("LENGTH(" + text + ") <= " + max);
                yield "(" + String.join(" AND ", parts) + ")";
            }
            case "NUMERIC_RANGE_VALIDATION" -> {
                boolean include = flag(rule, "includeBoundary");
                BigDecimal min = optionalDecimal(rule, "minValue");
                BigDecimal max = optionalDecimal(rule, "maxValue");
                List<String> parts = new ArrayList<>();
                if (min != null) parts.add(column + (include ? " >= " : " > ") + min.toPlainString());
                if (max != null) parts.add(column + (include ? " <= " : " < ") + max.toPlainString());
                yield "(" + String.join(" AND ", parts) + ")";
            }
            case "ENUM_VALIDATION" -> {
                boolean ignoreCase = flag(rule, "ignoreCase");
                List<String> literals = new ArrayList<>();
                for (String value : texts(rule, "validValues", MAX_VALUES)) {
                    literals.add(literal(dialect, ignoreCase ? value.toUpperCase(Locale.ROOT) : value));
                }
                yield "(" + (ignoreCase ? "UPPER(" + text + ")" : text) + " IN (" + String.join(", ", literals) + "))";
            }
            case "GROUP_FIELD_COMPLETENESS" -> {
                String allNotNull = String.join(" AND ", quotedColumns.stream().map(name -> name + " IS NOT NULL").toList());
                yield strategy(rule) == 1 ? "(" + allNotNull + ")"
                    : "((" + String.join(" AND ", quotedColumns.stream().map(name -> name + " IS NULL").toList())
                        + ") OR (" + allNotNull + "))";
            }
            default -> throw new IllegalArgumentException("no single condition for rule type " + type);
        };
    }

    /** The column as text, so the length, position and pattern functions work on a column of any type. */
    private static String asText(String dialect, String quotedColumn) {
        return "CAST(" + quotedColumn + " AS " + (POSTGRESQL.equals(dialect) ? "text" : "STRING") + ")";
    }

    /** qData's allowed-character form as one regular expression: the chosen classes, one or more times. */
    private static String characterPattern(List<String> classes) {
        StringBuilder body = new StringBuilder();
        for (String item : classes) body.append(CHARACTER_CLASSES.get(item));
        return "^[" + body + "]+$";
    }

    /** The quoted left and right columns of one time-order condition, found among the rule's columns by name. */
    private static String[] sides(Map<String, Object> condition, List<String> columns, List<String> quotedColumns) {
        return new String[] {quotedColumns.get(columns.indexOf(text(condition, "leftField", 255))),
            quotedColumns.get(columns.indexOf(text(condition, "rightField", 255)))};
    }

    private static String compare(String[] sides, Map<String, Object> condition) {
        return sides[0] + " " + text(condition, "operator", 2) + " " + sides[1];
    }

    /** qData's fill strategy of the group rule: 1 every column filled, 2 all empty or all filled; absent is 1. */
    private static int strategy(Map<String, Object> rule) {
        Integer strategy = optionalInteger(rule, "fillStrategy", 1, 2);
        return strategy == null ? 1 : strategy;
    }

    private static void requireDialect(String dialect) {
        if (dialect == null || !DIALECTS.contains(dialect)) {
            throw new IllegalArgumentException("unsupported dialect: " + dialect);
        }
    }

    private static void requireQuoted(List<String> columns, List<String> quotedColumns) {
        if (columns == null || quotedColumns == null || columns.size() != quotedColumns.size() || columns.isEmpty()) {
            throw new IllegalArgumentException("quoted columns must line up with the rule's columns");
        }
    }

    private interface Fragment {
        String of(Map<String, Object> condition);
    }

    /** Several conditions are parenthesized and joined; a lone one stands as it is. */
    private static String join(List<Map<String, Object>> conditions, String operator, Fragment fragment) {
        if (conditions.size() == 1) return fragment.of(conditions.get(0));
        List<String> parts = new ArrayList<>();
        for (Map<String, Object> condition : conditions) parts.add("(" + fragment.of(condition) + ")");
        return String.join(operator, parts);
    }

    private static boolean ignoresNull(Map<String, Object> rule) {
        return flag(rule, "ignoreNullValue");
    }

    private static void oneColumn(List<String> columns) {
        if (columns.size() != 1) throw invalid();
    }

    /** A boolean switch: absent is off; JSON booleans, 0 / 1 and their text forms are accepted. */
    private static boolean flag(Map<String, Object> form, String key) {
        Object value = form.get(key);
        if (value == null) return false;
        if (value instanceof Boolean known) return known;
        if (value instanceof String text) {
            if ("1".equals(text) || "true".equals(text)) return true;
            if ("0".equals(text) || "false".equals(text)) return false;
        }
        if (value instanceof Number number) return number.intValue() == 1;
        throw invalid();
    }

    /** An integer the form must carry, inside its inclusive bounds. */
    private static int requireInteger(Map<String, Object> form, String key, int min, int max) {
        Integer value = optionalInteger(form, key, min, max);
        if (value == null) throw invalid();
        return value;
    }

    private static Integer optionalInteger(Map<String, Object> form, String key, int min, int max) {
        Object raw = form.get(key);
        if (raw == null || raw instanceof String text && text.isBlank()) return null;
        if (raw instanceof Boolean) throw invalid();
        int value;
        try {
            value = new BigDecimal(raw.toString().strip()).intValueExact();
        } catch (NumberFormatException | ArithmeticException ex) {
            throw invalid();
        }
        if (value < min || value > max) throw invalid();
        return value;
    }

    private static BigDecimal optionalDecimal(Map<String, Object> form, String key) {
        Object raw = form.get(key);
        if (raw == null || raw instanceof String text && text.isBlank()) return null;
        if (raw instanceof Boolean) throw invalid();
        try {
            // Without trailing zeros, so 1000.0 compares as 1000 however the form sent it.
            return new BigDecimal(raw.toString().strip()).stripTrailingZeros();
        } catch (NumberFormatException ex) {
            throw invalid();
        }
    }

    /** A text field: absent or blank is empty; scalars are read as their text. */
    private static String text(Map<String, Object> form, String key, int max) {
        Object raw = form.get(key);
        if (raw == null) return "";
        if (raw instanceof String text && text.isBlank()) return "";
        if (raw instanceof Map || raw instanceof List) throw invalid();
        String value = raw.toString().strip();
        if (value.length() > max) throw invalid();
        return value;
    }

    /** A list of distinct, non-blank scalars, each at most 256 characters. */
    private static List<String> texts(Map<String, Object> form, String key, int max) {
        Object raw = form.get(key);
        if (raw == null) return List.of();
        if (!(raw instanceof List<?> list) || list.size() > max) throw invalid();
        List<String> values = new ArrayList<>();
        for (Object item : list) {
            if (item == null || item instanceof Map || item instanceof List || item instanceof Boolean) throw invalid();
            String value = item.toString().strip();
            if (value.isEmpty() || value.length() > 256) throw invalid();
            values.add(value);
        }
        if (new LinkedHashSet<>(values).size() != values.size()) throw invalid();
        return values;
    }

    private static List<Map<String, Object>> conditions(Map<String, Object> form) {
        Object raw = form.get("conditions");
        if (raw == null) return List.of();
        if (!(raw instanceof List<?> list)) throw invalid();
        List<Map<String, Object>> conditions = new ArrayList<>();
        for (Object item : list) {
            if (!(item instanceof Map<?, ?> map)) throw invalid();
            Map<String, Object> condition = new java.util.LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                if (!(entry.getKey() instanceof String key)) throw invalid();
                condition.put(key, entry.getValue());
            }
            conditions.add(condition);
        }
        return conditions;
    }

    private static ResponseStatusException invalid() {
        return bad("评测规则无效");
    }
}
