package tech.wdata.quality;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static tech.wdata.quality.QualityRules.DORIS;
import static tech.wdata.quality.QualityRules.POSTGRESQL;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

/**
 * The seven rule types on plain text: each type's valid and error condition in both dialects under
 * both null settings, the statements built around them, and every refusal of the form validation.
 * The conditions are what the real-database cases of the execution slice run; here they are exact.
 */
class QualityRulesTest {
    private static final String DECIMAL = "DECIMAL_PRECISION_VALIDATION";
    private static final String CHARACTER = "CHARACTER_VALIDATION";
    private static final String LENGTH = "LENGTH_VALIDATION";
    private static final String RANGE = "NUMERIC_RANGE_VALIDATION";
    private static final String ENUM = "ENUM_VALIDATION";
    private static final String GROUP = "GROUP_FIELD_COMPLETENESS";
    private static final String TIME = "TIME_ORDER_VALIDATION";

    private static final List<String> ONE = List.of("amount");
    private static final List<String> ONE_PG = List.of("\"amount\"");
    private static final List<String> ONE_DORIS = List.of("`amount`");
    private static final String TEXT_PG = "CAST(\"amount\" AS text)";
    private static final String TEXT_DORIS = "CAST(`amount` AS STRING)";
    private static final String DOT_PG = "POSITION('.' IN " + TEXT_PG + ")";
    private static final String DOT_DORIS = "INSTR(" + TEXT_DORIS + ", '.')";

    private static String valid(String dialect, String type, Map<String, Object> rule) {
        return QualityRules.validCondition(dialect, type, ONE, POSTGRESQL.equals(dialect) ? ONE_PG : ONE_DORIS, rule);
    }

    private static String error(String dialect, String type, Map<String, Object> rule) {
        return QualityRules.errorCondition(dialect, type, ONE, POSTGRESQL.equals(dialect) ? ONE_PG : ONE_DORIS, rule);
    }

    private static Map<String, Object> rule(Object... pairs) {
        java.util.Map<String, Object> rule = new java.util.LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) rule.put((String) pairs[i], pairs[i + 1]);
        return rule;
    }

    private static void refused(String type, List<String> columns, Map<String, Object> rule) {
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> QualityRules.validate(type, columns, rule));
        assertEquals(400, ex.getStatusCode().value());
        assertEquals("评测规则无效", ex.getReason());
    }

    private static void accepted(String type, List<String> columns, Map<String, Object> rule) {
        QualityRules.validate(type, columns, rule);
    }

    @Test
    void decimalPrecisionCountsANullAsPassingOnlyWhenTheFormIgnoresNulls() {
        Map<String, Object> strict = rule("scale", 2);
        String passPg = "(LENGTH(" + TEXT_PG + ") - " + DOT_PG + " = 2 AND " + DOT_PG + " > 0)";
        assertEquals(passPg, valid(POSTGRESQL, DECIMAL, strict));
        assertEquals("(\"amount\" IS NULL OR NOT (" + passPg + "))", error(POSTGRESQL, DECIMAL, strict));
        String passDoris = "(LENGTH(" + TEXT_DORIS + ") - " + DOT_DORIS + " = 2 AND " + DOT_DORIS + " > 0)";
        assertEquals("(`amount` IS NULL OR NOT (" + passDoris + "))", error(DORIS, DECIMAL, strict));

        Map<String, Object> lenient = rule("scale", 2, "ignoreNullValue", true);
        assertEquals("(\"amount\" IS NULL OR " + passPg + ")", valid(POSTGRESQL, DECIMAL, lenient));
        assertEquals("NOT (" + passPg + ")", error(POSTGRESQL, DECIMAL, lenient));
        assertEquals("(`amount` IS NULL OR " + passDoris + ")", valid(DORIS, DECIMAL, lenient));

        Map<String, Object> integers = rule("scale", 2, "skipInteger", true);
        assertEquals("(" + DOT_PG + " = 0 OR " + passPg + ")", valid(POSTGRESQL, DECIMAL, integers));
        accepted(DECIMAL, ONE, integers);
    }

    @Test
    void characterValidationBuildsThePatternFromTheClassesOrTakesTheRegex() {
        Map<String, Object> classes = rule("allowedChars", List.of("1", "2"), "ignoreNullValue", true);
        // The pattern's end anchor is a dollar sign, which the read-only query entry refuses in a
        // statement: the literal builder produces it when the statement runs instead.
        String pgPattern = "(CAST(\"amount\" AS text) ~ ('^[0-9a-zA-Z]+' || CHR(36)))";
        assertEquals("(\"amount\" IS NULL OR " + pgPattern + ")", valid(POSTGRESQL, CHARACTER, classes));
        assertEquals("NOT (" + pgPattern + ")", error(POSTGRESQL, CHARACTER, classes));
        assertEquals("(`amount` IS NULL OR REGEXP(CAST(`amount` AS STRING), CONCAT('^[0-9a-zA-Z]+', CHAR(36))))",
            valid(DORIS, CHARACTER, classes));
        assertEquals("REGEXP(CAST(`amount` AS STRING), CONCAT('^[0-9a-zA-Z]+', CHAR(36)))", valid(DORIS, CHARACTER,
            rule("allowedChars", List.of("1", "2"))));

        // A backslash in the pattern is built the same way: the engine sees \s, the statement text does not.
        Map<String, Object> withSpace = rule("allowedChars", List.of("1", "3"));
        assertEquals("(CAST(\"amount\" AS text) ~ ('^[0-9' || CHR(92) || 's]+' || CHR(36)))",
            valid(POSTGRESQL, CHARACTER, withSpace));
        assertEquals("REGEXP(CAST(`amount` AS STRING), CONCAT('^[0-9', CHAR(92), 's]+', CHAR(36)))",
            valid(DORIS, CHARACTER, withSpace));
        assertEquals("REGEXP(CAST(`amount` AS STRING), CONCAT('^[0-9[:punct:]]+', CHAR(36)))",
            valid(DORIS, CHARACTER, rule("allowedChars", List.of("1", "4"))));

        Map<String, Object> regex = rule("useRegexFlag", true, "regex", "^[A-Z]{3}-\\d{2}$");
        String pgRegex = "('^[A-Z]{3}-' || CHR(92) || 'd{2}' || CHR(36))";
        String dorisRegex = "CONCAT('^[A-Z]{3}-', CHAR(92), 'd{2}', CHAR(36))";
        assertEquals("(CAST(\"amount\" AS text) ~ " + pgRegex + ")", valid(POSTGRESQL, CHARACTER, regex));
        assertEquals("REGEXP(CAST(`amount` AS STRING), " + dorisRegex + ")", valid(DORIS, CHARACTER, regex));
        // Not ignoring nulls: a null is an error.
        assertEquals("(\"amount\" IS NULL OR NOT ((CAST(\"amount\" AS text) ~ " + pgRegex + ")))",
            error(POSTGRESQL, CHARACTER, regex));
        // A quote inside a pattern is doubled in the literal; the three refused characters are built at run time.
        assertEquals("'it''s'", QualityRules.literal(POSTGRESQL, "it's"));
        assertEquals("'it''s'", QualityRules.literal(DORIS, "it's"));
        assertEquals("CONCAT('a', CHAR(92), 'b')", QualityRules.literal(DORIS, "a\\b"));
        assertEquals("('a' || CHR(92) || 'b')", QualityRules.literal(POSTGRESQL, "a\\b"));
        assertEquals("CHAR(35)", QualityRules.literal(DORIS, "#"));
        assertEquals("('''' || CHR(35))", QualityRules.literal(POSTGRESQL, "'#"));
    }

    @Test
    void lengthValidationBundlesBothBounds() {
        Map<String, Object> form = rule("minLength", 1, "maxLength", 5);
        String pass = "(LENGTH(" + TEXT_PG + ") >= 1 AND LENGTH(" + TEXT_PG + ") <= 5)";
        assertEquals(pass, valid(POSTGRESQL, LENGTH, form));
        assertEquals("(\"amount\" IS NULL OR NOT (" + pass + "))", error(POSTGRESQL, LENGTH, form));
        assertEquals("(LENGTH(" + TEXT_DORIS + ") >= 1 AND LENGTH(" + TEXT_DORIS + ") <= 5)", valid(DORIS, LENGTH, form));
        assertEquals("(LENGTH(" + TEXT_PG + ") <= 5)", valid(POSTGRESQL, LENGTH, rule("maxLength", 5)));
        assertEquals("(LENGTH(" + TEXT_PG + ") >= 1)", valid(POSTGRESQL, LENGTH, rule("minLength", 1)));
        assertEquals("(\"amount\" IS NULL OR NOT ((LENGTH(" + TEXT_PG + ") >= 1)))", error(POSTGRESQL, LENGTH,
            rule("minLength", 1, "ignoreNullValue", "0")));
        assertEquals("(LENGTH(" + TEXT_DORIS + ") >= 1 AND LENGTH(" + TEXT_DORIS + ") <= 5)",
            valid(DORIS, LENGTH, form));
    }

    @Test
    void numericRangeComparesTheColumnItselfAndHonoursTheBoundary() {
        Map<String, Object> exclusive = rule("minValue", 0, "maxValue", 100, "includeBoundary", false);
        assertEquals("(\"amount\" > 0 AND \"amount\" < 100)", valid(POSTGRESQL, RANGE, exclusive));
        assertEquals("NOT ((\"amount\" > 0 AND \"amount\" < 100))", error(POSTGRESQL, RANGE, exclusive));
        assertEquals("(`amount` > 0 AND `amount` < 100)", valid(DORIS, RANGE, exclusive));
        // The boundary is excluded unless the form includes it, as in qData; numbers print without trailing zeros.
        assertEquals("(\"amount\" > 0.5 AND \"amount\" < 1000)", valid(POSTGRESQL, RANGE,
            rule("minValue", 0.5, "maxValue", 1000.0)));
        assertEquals("(\"amount\" >= 0.5 AND \"amount\" <= 1000)", valid(POSTGRESQL, RANGE,
            rule("minValue", 0.5, "maxValue", 1000.0, "includeBoundary", true)));
        assertEquals("(\"amount\" < 100)", valid(POSTGRESQL, RANGE, rule("maxValue", "100", "includeBoundary", "0")));
    }

    @Test
    void enumValidationMatchesWholeValuesOptionallyIgnoringCase() {
        Map<String, Object> exact = rule("validValues", List.of("a", "b"));
        assertEquals("(" + TEXT_PG + " IN ('a', 'b'))", valid(POSTGRESQL, ENUM, exact));
        assertEquals("NOT ((" + TEXT_PG + " IN ('a', 'b')))", error(POSTGRESQL, ENUM, exact));
        Map<String, Object> insensitive = rule("validValues", List.of("a", "b"), "ignoreCase", true);
        assertEquals("(UPPER(" + TEXT_DORIS + ") IN ('A', 'B'))", valid(DORIS, ENUM, insensitive));
        assertEquals("(UPPER(" + TEXT_PG + ") IN ('O''X'))", valid(POSTGRESQL, ENUM,
            rule("validValues", List.of("o'x"), "ignoreCase", true)));
    }

    @Test
    void groupCompletenessRequiresEveryColumnOrAllOrNone() {
        List<String> columns = List.of("a", "b");
        List<String> pg = List.of("\"a\"", "\"b\"");
        List<String> doris = List.of("`a`", "`b`");
        String every = "(\"a\" IS NOT NULL AND \"b\" IS NOT NULL)";
        assertEquals(every, QualityRules.validCondition(POSTGRESQL, GROUP, columns, pg, rule("fillStrategy", 1)));
        // An absent strategy is qData's default, every column filled.
        assertEquals(every, QualityRules.validCondition(POSTGRESQL, GROUP, columns, pg, rule()));
        assertEquals("NOT (" + every + ")", QualityRules.errorCondition(POSTGRESQL, GROUP, columns, pg, rule()));
        String allOrNone = "((\"a\" IS NULL AND \"b\" IS NULL) OR " + every + ")";
        assertEquals(allOrNone, QualityRules.validCondition(POSTGRESQL, GROUP, columns, pg, rule("fillStrategy", 2)));
        assertEquals("NOT (" + allOrNone + ")", QualityRules.errorCondition(POSTGRESQL, GROUP, columns, pg, rule("fillStrategy", "2")));
        assertEquals("(`a` IS NOT NULL AND `b` IS NOT NULL)", QualityRules.validCondition(DORIS, GROUP, columns, doris, rule()));
    }

    @Test
    void timeOrderComparesColumnsAndTreatsNullsByTheForm() {
        List<String> columns = List.of("start_at", "end_at");
        List<String> pg = List.of("\"start_at\"", "\"end_at\"");
        Map<String, Object> strict = rule("conditions", List.of(Map.of("leftField", "start_at", "operator", "<",
            "rightField", "end_at")));
        assertEquals("\"start_at\" < \"end_at\"", QualityRules.validCondition(POSTGRESQL, TIME, columns, pg, strict));
        assertEquals("(\"start_at\" IS NULL OR \"end_at\" IS NULL OR NOT (\"start_at\" < \"end_at\"))",
            QualityRules.errorCondition(POSTGRESQL, TIME, columns, pg, strict));
        Map<String, Object> lenient = rule("ignoreNullValue", true, "conditions", List.of(Map.of("leftField", "start_at",
            "operator", "<", "rightField", "end_at")));
        assertEquals("(\"start_at\" IS NULL OR \"end_at\" IS NULL OR \"start_at\" < \"end_at\")",
            QualityRules.validCondition(POSTGRESQL, TIME, columns, pg, lenient));
        assertEquals("(NOT (\"start_at\" < \"end_at\"))", QualityRules.errorCondition(POSTGRESQL, TIME, columns, pg, lenient));
        // Several conditions: all must hold to pass, any one failing makes the row fail.
        Map<String, Object> twice = rule("conditions", List.of(
            Map.of("leftField", "start_at", "operator", "<", "rightField", "end_at"),
            Map.of("leftField", "end_at", "operator", "<=", "rightField", "end_at")));
        assertEquals("(\"start_at\" < \"end_at\") AND (\"end_at\" <= \"end_at\")",
            QualityRules.validCondition(POSTGRESQL, TIME, columns, pg, twice));
        assertEquals("`start_at` < `end_at`", QualityRules.validCondition(DORIS, TIME, columns,
            List.of("`start_at`", "`end_at`"), strict));
    }

    @Test
    void statementsWrapTheConditionsWithTheFilter() {
        assertEquals("SELECT COUNT(*) AS wdata_total, SUM(CASE WHEN \"amount\" IS NULL THEN 1 ELSE 0 END) "
            + "AS wdata_problems FROM \"orders\" WHERE (id > 1)",
            QualityRules.countStatement("\"orders\"", "\"amount\" IS NULL", "id > 1"));
        assertEquals("SELECT COUNT(*) AS wdata_total, SUM(CASE WHEN \"amount\" IS NULL THEN 1 ELSE 0 END) "
            + "AS wdata_problems FROM \"orders\"",
            QualityRules.countStatement("\"orders\"", "\"amount\" IS NULL", null));
        assertEquals("SELECT * FROM \"orders\" WHERE (\"amount\" IS NULL) AND (id > 1)",
            QualityRules.failingStatement("\"orders\"", "\"amount\" IS NULL", "id > 1"));
        assertEquals("SELECT * FROM `orders` WHERE (`amount` IS NOT NULL)",
            QualityRules.passingStatement("`orders`", "`amount` IS NOT NULL", null));
    }

    @Test
    void identifiersAreQuotedPerDialectAndDialectsAreClosed() {
        assertEquals("\"a\"\"b\"", QualityRules.quote(POSTGRESQL, "a\"b"));
        assertEquals("`a``b`", QualityRules.quote(DORIS, "a`b"));
        assertEquals("\"select\"", QualityRules.quote(POSTGRESQL, "select"));
        assertThrows(IllegalArgumentException.class, () -> QualityRules.quote("MySQL", "a"));
        assertThrows(IllegalArgumentException.class,
            () -> QualityRules.errorCondition("MySQL", DECIMAL, ONE, ONE_PG, rule("scale", 1)));
        assertThrows(IllegalArgumentException.class,
            () -> QualityRules.errorCondition(POSTGRESQL, DECIMAL, List.of("a", "b"), ONE_PG, rule("scale", 1)));
        assertFalse(QualityRules.singleColumn(GROUP));
        assertFalse(QualityRules.singleColumn(TIME));
        assertTrue(QualityRules.singleColumn(DECIMAL));
        assertTrue(QualityRules.hasIgnoreNull(TIME));
        assertFalse(QualityRules.hasIgnoreNull(ENUM));
    }

    @Test
    void everyMalformedFormIsRefusedBeforeAnyStatementExists() {
        refused("COMPOSITE_UNIQUENESS_VALIDATION", ONE, rule());
        refused(null, ONE, rule());
        refused(DECIMAL, ONE, null);
        refused(DECIMAL, List.of(), rule("scale", 1));
        refused(DECIMAL, List.of("a", "a"), rule("scale", 1));
        refused(DECIMAL, List.of("a", "b"), rule("scale", 1));
        refused(DECIMAL, ONE, rule());
        refused(DECIMAL, ONE, rule("scale", 31));
        refused(DECIMAL, ONE, rule("scale", -1));
        refused(DECIMAL, ONE, rule("scale", 1.5));
        refused(DECIMAL, ONE, rule("scale", 1, "skipInteger", "maybe"));

        refused(CHARACTER, ONE, rule("useRegexFlag", true));
        refused(CHARACTER, ONE, rule("useRegexFlag", true, "regex", " "));
        refused(CHARACTER, ONE, rule("allowedChars", List.of()));
        refused(CHARACTER, ONE, rule("allowedChars", List.of("9")));
        accepted(CHARACTER, ONE, rule("allowedChars", List.of("1", "4"), "ignoreNullValue", "0"));

        refused(LENGTH, ONE, rule());
        refused(LENGTH, ONE, rule("minLength", 5, "maxLength", 1));
        refused(LENGTH, ONE, rule("minLength", -1));
        refused(LENGTH, ONE, rule("maxLength", 100_001));
        accepted(LENGTH, ONE, rule("minLength", 0));

        refused(RANGE, ONE, rule());
        refused(RANGE, ONE, rule("minValue", 5, "maxValue", 1));
        refused(RANGE, ONE, rule("minValue", "abc"));
        refused(RANGE, ONE, rule("minValue", true));
        accepted(RANGE, ONE, rule("minValue", "1e3"));
        accepted(RANGE, ONE, rule("maxValue", -2.5));

        refused(ENUM, ONE, rule());
        refused(ENUM, ONE, rule("validValues", List.of("a", " ")));
        refused(ENUM, ONE, rule("validValues", List.of("a", "a")));
        refused(ENUM, ONE, rule("validValues", List.of("a", List.of("b"))));
        refused(ENUM, ONE, rule("validValues", "a"));
        accepted(ENUM, ONE, rule("validValues", List.of("a", 2)));

        refused(GROUP, ONE, rule("fillStrategy", 3));
        refused(GROUP, List.of("a", "b"), rule("fillStrategy", "0"));
        accepted(GROUP, List.of("a", "b"), rule());

        refused(TIME, List.of("a", "b"), rule());
        refused(TIME, List.of("a", "b"), rule("conditions", List.of()));
        refused(TIME, List.of("a", "b"), rule("conditions", List.of(Map.of("leftField", "a", "operator", "LIKE",
            "rightField", "b"))));
        refused(TIME, List.of("a", "b"), rule("conditions", List.of(Map.of("leftField", "a", "operator", "<",
            "rightField", "c"))));
        refused(TIME, List.of("a", "b"), rule("conditions", List.of(Map.of("leftField", "a", "operator", "<"))));
        refused(TIME, List.of("a", "b"), rule("conditions", List.of("a < b")));
        accepted(TIME, List.of("a", "b"), rule("ignoreNullValue", "true", "conditions", List.of(Map.of("leftField", "a",
            "operator", "<=", "rightField", "b"))));
    }
}
