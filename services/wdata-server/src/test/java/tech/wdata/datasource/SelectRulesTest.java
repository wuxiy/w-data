package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

/**
 * The statement and fragment rules of the read-only query entry, on plain text: the rules must
 * refuse every write shape, every text whose reading depends on the database's own lexer, and never
 * punish a keyword that only lives in a comment, a literal or a quoted identifier.
 */
class SelectRulesTest {

    /**
     * Round 2 of the closure audit: a quote inside what both engines read as a comment, then the
     * wrapper's closing parenthesis after the comment ends. A scan that read {@code --x} as code, or
     * ended the block comment at the first close, was in literal mode across the engine's comment
     * end and hid the second statement.
     */
    private static final List<String> COMMENT_DRIFT_STATEMENTS = List.of(
        "SELECT 1 --x'a\n) w; DROP TABLE t; --'",
        "SELECT 1 --'a\n) w; DROP TABLE t; --'",
        "SELECT 1 ---'a\n) w; DROP TABLE t; --'",
        "SELECT 1 --1'a\n) w; DROP TABLE t; --'",
        "SELECT 1 --x'a\r\n) w; DROP TABLE t; --'",
        "SELECT 1 /* /* */ 'a */ ) w; DROP TABLE t; --'");

    /** The same shape with separators and controls the rules refuse rather than rely on an engine's reading of. */
    private static final List<String> REFUSED_SEPARATORS = List.of("\r", "\u2028", "\u2029", "\u0085", "\u000b", "\u000c");

    private static final List<String> COMMENT_DRIFT_FRAGMENTS = List.of(
        "a = 1 --x'a\n) OR 1=1; DROP TABLE t; --'",
        "a = 1 --x'a\n) OR sleep(5) > 0; --'",
        "a = 1 --x'a\n) OR 1=1 UNION SELECT 1; --'",
        "a = 1 /* /* */ 'a */ ) OR 1=1; DROP TABLE t; --'");

    private static ResponseStatusException bad(Runnable action) {
        return assertThrows(ResponseStatusException.class, action::run);
    }

    private static void refused(String statement) {
        ResponseStatusException ex = bad(() -> SelectRules.requireQueryStatement(statement));
        assertEquals(400, ex.getStatusCode().value(), statement);
        assertEquals("只接受一条只读查询语句", ex.getReason(), statement);
    }

    private static void accepted(String statement) {
        assertEquals(statement.strip(), SelectRules.requireQueryStatement(statement));
    }

    private static void assertFragmentOk(String fragment) {
        SelectRules.requireFilterFragment(fragment);
    }

    private static void assertFragmentRefused(String fragment) {
        ResponseStatusException ex = bad(() -> SelectRules.requireFilterFragment(fragment));
        assertEquals(400, ex.getStatusCode().value(), fragment);
        assertEquals("过滤条件无效", ex.getReason(), fragment);
    }

    private static int fragmentStatus(String fragment) {
        return bad(() -> SelectRules.requireFilterFragment(fragment)).getStatusCode().value();
    }

    @Test
    void acceptsPlainSelectsWithAndWithoutWrappingRelevantShapes() {
        accepted("SELECT 1");
        accepted("select id, name from t where id > 1");
        accepted("  SELECT * FROM t  ");
        accepted("SELECT * FROM t;");
        accepted("(SELECT 1) UNION (SELECT 2)");
        accepted("WITH total AS (SELECT count(*) AS n FROM t) SELECT n FROM total");
        accepted("with c as (select 1 as one) select one from c");
        accepted("SELECT \"a'b\", 'it''s', \"a\"\"b\" FROM t WHERE a = 'x' AND b = \"y\"");
    }

    @Test
    void refusesNullBlankOverlongAndNonQueries() {
        refused(null);
        refused("   ");
        refused("a".repeat(20001));
        refused("INSERT INTO t VALUES (1)");
        refused("UPDATE t SET a = 1");
        refused("DELETE FROM t");
        refused("EXPLAIN SELECT 1");
        refused("VALUES (1)");
        refused("1; SELECT 1");
        refused("SET search_path TO public; SELECT 1");
    }

    @Test
    void refusesAnythingButExactlyOneStatement() {
        refused("SELECT 1; SELECT 2");
        refused("SELECT 1;;");
        refused("SELECT 1; DROP TABLE t");
        refused("SELECT 1 ; drop table t");
        refused("/* c */ SELECT 1; /* c */ SELECT 2");
    }

    @Test
    void refusesWriteKeywordsWhereverTheyReallyAppear() {
        refused("SELECT * FROM t INTO OUTFILE '/tmp/x'");
        refused("SELECT 1 INTO new_table");
        refused("WITH w AS (INSERT INTO t VALUES (1) RETURNING *) SELECT * FROM w");
        refused("WITH w AS (SELECT 1) DELETE FROM t");
        refused("WITH w AS (SELECT 1) UPDATE t SET a = 1");
        refused("WITH w AS (SELECT 1) SELECT * FROM w; INSERT INTO log VALUES (2)");
        refused("SELECT lower('x') FROM t WHERE a = 1 FOR UPDATE");
        refused("SELECT * FROM t LOCK IN SHARE MODE");
        refused("CALL do_stuff()");
        refused("COPY t TO STDOUT");
        refused("SELECT * FROM t; TRUNCATE t");
        refused("GRANT SELECT ON t TO someone");
        refused("SELECT exec('something')");
        refused("SELECT * FROM t /* + */ MERGE INTO u USING t ON 1=1");
    }

    @Test
    void keywordsInsideCommentsAndLiteralsDoNotTriggerAResusal() {
        accepted("SELECT 'insert into t' AS w, 'drop' AS d FROM t -- update me\n");
        accepted("SELECT /* delete or update */ 1 FROM t");
        accepted("SELECT 'it''s a ''delete''' FROM t");
        accepted("-- INSERT INTO t\nSELECT 1");
        accepted("/* ' */ SELECT 1 /* ' */");
    }

    @Test
    void aQuoteInsideACommentCannotSmuggleTextAfterIt() {
        refused("SELECT 1 -- x' \nINSERT INTO t VALUES (1)");
        refused("SELECT 1 /* ' */ DELETE FROM t /* ' */");
    }

    @Test
    void aQuoteInsideACommentCannotPutTheScanIntoLiteralModeAcrossTheCommentsEnd() {
        for (String payload : COMMENT_DRIFT_STATEMENTS) refused(payload);
        for (String separator : REFUSED_SEPARATORS) {
            refused("SELECT 1 --x'a" + separator + ") w; DROP TABLE t; --'");
        }
        for (String fragment : COMMENT_DRIFT_FRAGMENTS) assertFragmentRefused(fragment);
    }

    /** A backslash before a quote extends a literal on Doris and in PostgreSQL's E'' strings; a dollar sign opens dollar quotes or a parameter. */
    @Test
    void refusesABackslashAndADollarSignWhereverTheyAppear() {
        refused("SELECT 'a\\'b'); DROP TABLE x; --");
        refused("SELECT E'a\\'b'); DROP TABLE x; --");
        refused("SELECT \"a\\\" FROM t");
        refused("SELECT a \\ b");
        refused("SELECT 1 -- a\\b\n");
        refused("SELECT $$a'$$; DROP TABLE x; --'");
        refused("SELECT $tag$a'$tag$; DROP TABLE x; --'");
        refused("SELECT $1");
        refused("SELECT a$b FROM t");
        refused("SELECT '$' AS price");
        assertFragmentRefused("name = 'x\\'y' OR 1=1");
        assertFragmentRefused("name = $$x$$");
        assertFragmentRefused("a$b > 1");
    }

    /** A hash mark is a comment on MySQL and an operator on PostgreSQL: no one scan can read it as both. */
    @Test
    void refusesAHashMark() {
        refused("SELECT 1 AS x) AS wdata_sel # don't\n; DROP TABLE x; --'");
        refused("SELECT 1 # 2");
        refused("SELECT '#' AS tag");
        assertFragmentRefused("a # b");
    }

    @Test
    void refusesCharactersThatAreNotText() {
        refused("SELECT 'a\u0000b'");
        refused("SELECT 1\u0000; DROP TABLE x");
        refused("SELECT '\ud800'");
        refused("SELECT '\udc00abc'");
        assertFragmentRefused("a = 'x\u0000'");
        // A well-formed pair is text.
        accepted("SELECT '\ud83d\ude00'");
    }

    /**
     * Both engines end a line comment at a carriage return and do not end it at the Unicode line
     * separators or at the other control characters (measured on the isolated stack). The rules rely
     * on none of those readings and refuse the characters instead.
     */
    @Test
    void refusesControlCharactersAndUnusualLineSeparatorsWhereverTheyAppear() {
        for (char character : new char[] {'\u0001', '\u000b', '\u000c', '\u001f', '\u007f', '\u0085', '\u2028', '\u2029'}) {
            refused("SELECT 1 -- x" + character + "\n, 2");
            refused("SELECT '" + character + "' AS v");
            refused("SELECT 1" + character + " AS v");
            assertFragmentRefused("a = 1 -- x" + character + "\n");
        }
        // A tab, a line feed and a CRLF pair are text.
        accepted("SELECT 1 -- x\t\n, 2");
        accepted("SELECT 'a\tb\nc' AS v");
        accepted("SELECT 1 -- c\r\n, 2");
    }

    /** Both engines end a line comment at a lone carriage return as well: it is refused rather than modelled. */
    @Test
    void aLineCommentEndsAtALineFeedOrACrlfPairAndALoneCarriageReturnIsRefused() {
        accepted("SELECT 1 -- comment\r\n");
        accepted("SELECT 1 -- c\r\n, 2");
        accepted("SELECT 1\r\n -- c\r\n");
        refused("SELECT 1 -- c\r; DROP TABLE t");
        refused("SELECT 1 AS x) AS wdata_sel -- c\r; DROP TABLE t; --'");
        refused("SELECT 'a\rb'");
        refused("SELECT 1\r");
        assertFragmentRefused("a > 1 -- c\r; DROP TABLE t");
    }

    /** A quote inside a backtick-quoted identifier desynchronises a scan that does not know backticks (Doris). */
    @Test
    void readsBackticksAsIdentifierQuotesAndRefusesTheOnesThatNeverClose() {
        refused("SELECT 1 AS `a'`) AS wdata_sel; DROP TABLE x; --'");
        refused("SELECT `a'`; DROP TABLE x; --'");
        refused("SELECT 1 AS `a");
        // Generated Doris statements quote identifiers with backticks and keep passing.
        accepted("SELECT * FROM `db`.`tbl` WHERE `a``b` = 1");
        accepted("SELECT 1 AS `a'b`");
        assertFragmentRefused("a = `x");
        assertFragmentOk("`col` = `a'b`");
    }

    /** Any two dashes start a line comment on both engines, whatever follows; the line feed ends it. */
    @Test
    void twoDashesAlwaysStartALineComment() {
        accepted("SELECT 1 --x");
        accepted("SELECT 1--1");
        accepted("SELECT 1 -- comment");
        accepted("SELECT 1 -- don't\n, 2");
        accepted("-- don't\nSELECT 1");
        accepted("SELECT 1 --\n, 2");
        accepted("SELECT 1 --\t, 2");
        accepted("SELECT 1 - -1");
        // To the end of the text there is only the comment, for the engines as well: nothing is hidden.
        accepted("SELECT 1--1; DROP TABLE t; --");
        assertFragmentOk("a > 1--1; DROP TABLE x");
        // What follows the line feed is code, whoever opened the comment before it.
        refused("--x'\nDELETE FROM t");
        assertFragmentOk("a > 1 -- union\n");
        assertFragmentOk("a > 1 - -1");
    }

    /** Both engines nest block comments; the scan ends one at its first close, so an opener inside is refused. */
    @Test
    void refusesANestedBlockCommentAndTheCommentsThatNeverClose() {
        refused("SELECT 1 /* /* */");
        refused("SELECT 1 /* a /* b */ c */");
        assertFragmentRefused("a /* /* */");
        refused("SELECT 1 /*! ; DROP TABLE x */ */");
        refused("SELECT /*+ SET_VAR(query_timeout=60) */ 1");
        refused("SELECT 1 /* a");
        refused("SELECT 1 /*");
        accepted("SELECT /* a */ 1");
        accepted("SELECT 1 /**/ /* delete or update */ FROM t");
        assertFragmentOk("a /* x */ > 1");
    }

    /** FOR UPDATE and FOR SHARE take locks; a read-only entry has no use for them. */
    @Test
    void refusesLockingClauses() {
        refused("SELECT * FROM t FOR UPDATE");
        refused("SELECT * FROM t FOR SHARE");
        refused("SELECT * FROM t FOR NO KEY UPDATE");
        refused("SELECT * FROM t FOR KEY SHARE");
        accepted("SELECT * FROM t WHERE note = 'for update'");
        accepted("SELECT \"for\" FROM t");
    }

    /** A denylist of the side-effect functions a plain SELECT can call; a quoted identifier is not a call. */
    @Test
    void refusesSideEffectFunctionsButNotQuotedIdentifiers() {
        for (String function : List.of("pg_terminate_backend(1)", "pg_cancel_backend(1)", "pg_advisory_lock(1)",
            "pg_notify('c', 'p')", "PG_SLEEP(1)", "set_config('a', 'b', false)", "lo_import('/etc/passwd')",
            "pg_read_file('/etc/passwd')", "dblink('host=x', 'select 1')", "SLEEP(1)", "get_lock('a', 1)",
            "release_lock('a')", "load_file('/etc/passwd')", "benchmark(1000, md5('x'))")) {
            refused("SELECT " + function);
            assertFragmentRefused("a > " + function);
        }
        accepted("SELECT \"sleep\", `benchmark`, \"pg_sleep\" FROM t");
        accepted("SELECT slept, sleepiness, asleep FROM t");
        accepted("SELECT 1 -- pg_sleep(1)\n");
        accepted("SELECT 'pg_terminate_backend' AS name");
    }

    @Test
    void fragmentRulesRefuseStatementsSubqueriesAndSetOperations() {
        assertFragmentOk("amount > 10");
        assertFragmentOk("name LIKE '%a%' AND (city = 'x' OR city = 'y')");
        assertFragmentOk("a BETWEEN 1 AND 2");
        assertFragmentOk("a IS NOT NULL");
        assertEquals(400, fragmentStatus("amount > 10;"));
        assertEquals(400, fragmentStatus("amount > 10 UNION ALL SELECT 1"));
        assertEquals(400, fragmentStatus("a INTERSECT b"));
        assertEquals(400, fragmentStatus("a EXCEPT b"));
        assertEquals(400, fragmentStatus("EXISTS (SELECT 1 FROM t)"));
        assertEquals(400, fragmentStatus("a IN (WITH x AS (SELECT 1) SELECT * FROM x)"));
        assertEquals(400, fragmentStatus("1 = 1 FOR UPDATE"));
        assertEquals(400, fragmentStatus("a FROM t"));
        assertEquals(400, fragmentStatus("a > (SELECT max(b) FROM t)"));
        assertEquals(400, fragmentStatus("(a > 1"));
        assertEquals(400, fragmentStatus("a > 1)"));
        assertEquals(400, fragmentStatus("INSERT INTO t VALUES (1)"));
        assertEquals(400, fragmentStatus("SET a = 1"));
        assertEquals(400, fragmentStatus("a".repeat(2001)));
        assertEquals(400, fragmentStatus(null));
        assertEquals(400, fragmentStatus("   "));
        // Comments and literals inside a fragment are not keywords either.
        assertFragmentOk("name = 'select from where' -- union\n");
        assertFragmentOk("note = 'a;b' AND (a = 1)");
    }

    /**
     * The principle as a check: for every text the scan accepts, a model of the two engines' lexers
     * (as measured on the isolated stack: any two dashes comment to the line end, block comments
     * nest, a doubled delimiter is an escaped one, a backslash escapes inside a literal) reads
     * exactly the code the scan reads. A scan stricter than that in a state-changing way, such as
     * reading {@code --x} as code, fails here.
     */
    @Test
    void whateverTheScanAcceptsTheEnginesReadAsTheSameCode() {
        java.util.Random random = new java.util.Random(20261219L);
        String alphabet = "ab'\"`-/*+! ;\n\r(),=\\$#x01";
        int accepted = 0;
        for (int sample = 0; sample < 20000; sample++) {
            int length = 1 + random.nextInt(18);
            StringBuilder text = new StringBuilder();
            for (int i = 0; i < length; i++) text.append(alphabet.charAt(random.nextInt(alphabet.length())));
            String scanned;
            try {
                scanned = SelectRules.scan(text.toString());
            } catch (ResponseStatusException ex) {
                // Refused text never reaches an engine.
                continue;
            }
            accepted++;
            assertEquals(engineCode(text.toString()), scanned, text.toString());
        }
        assertTrue(accepted >= 1000, String.valueOf(accepted));
    }

    private static String engineCode(String text) {
        StringBuilder out = new StringBuilder();
        int i = 0;
        while (i < text.length()) {
            char current = text.charAt(i);
            if (current == '\'' || current == '"' || current == '`') {
                i++;
                while (i < text.length()) {
                    if (text.charAt(i) == '\\' && i + 1 < text.length()) {
                        i += 2;
                    } else if (text.charAt(i) == current) {
                        if (i + 1 < text.length() && text.charAt(i + 1) == current) i += 2;
                        else {
                            i++;
                            break;
                        }
                    } else {
                        i++;
                    }
                }
                out.append(' ');
            } else if (current == '-' && i + 1 < text.length() && text.charAt(i + 1) == '-') {
                i += 2;
                while (i < text.length() && text.charAt(i) != '\n' && text.charAt(i) != '\r') i++;
            } else if (current == '/' && i + 1 < text.length() && text.charAt(i + 1) == '*') {
                int depth = 1;
                i += 2;
                while (i < text.length() && depth > 0) {
                    if (text.charAt(i) == '/' && i + 1 < text.length() && text.charAt(i + 1) == '*') {
                        depth++;
                        i += 2;
                    } else if (text.charAt(i) == '*' && i + 1 < text.length() && text.charAt(i + 1) == '/') {
                        depth--;
                        i += 2;
                    } else {
                        i++;
                    }
                }
                out.append(' ');
            } else {
                out.append(current);
                i++;
            }
        }
        return out.toString();
    }

    /** The one literal builder of generated statements and the rules agree: whatever the value, the statement passes. */
    @Test
    void theLiteralBuilderProducesOperandsTheRulesAccept() {
        List<String> values = List.of("", "plain", "it's", "$", "\\d+", "^\\d{2}$", "a$b#c\\e", "#1", "'", "''", "$$",
            "') ; DROP TABLE x; --", "-- not a comment here", "/* nor this */", "line\nbreak\ttab", "é中文", "\ud83d\ude00",
            "for update select sleep(1)");
        for (String dialect : List.of(SqlLiterals.POSTGRESQL, SqlLiterals.DORIS)) {
            for (String value : values) {
                String literal = SqlLiterals.text(dialect, value);
                assertTrue(literal.indexOf('\\') < 0 && literal.indexOf('$') < 0 && literal.indexOf('#') < 0, literal);
                accepted("SELECT " + literal + " AS v FROM t");
                assertFragmentOk("note = " + literal);
            }
        }
        // Plain values stay plain literals; the three refused characters are built when the statement runs.
        assertEquals("'it''s'", SqlLiterals.text(SqlLiterals.POSTGRESQL, "it's"));
        assertEquals("'it''s'", SqlLiterals.text(SqlLiterals.DORIS, "it's"));
        assertEquals("('^[0-9]+' || CHR(36))", SqlLiterals.text(SqlLiterals.POSTGRESQL, "^[0-9]+$"));
        assertEquals("CONCAT('^[0-9]+', CHAR(36))", SqlLiterals.text(SqlLiterals.DORIS, "^[0-9]+$"));
        assertEquals("(CHR(92) || 's')", SqlLiterals.text(SqlLiterals.POSTGRESQL, "\\s"));
        assertEquals("CONCAT(CHAR(92), 's')", SqlLiterals.text(SqlLiterals.DORIS, "\\s"));
        assertEquals("CHR(35)", SqlLiterals.text(SqlLiterals.POSTGRESQL, "#"));
        assertEquals("CHAR(35)", SqlLiterals.text(SqlLiterals.DORIS, "#"));
        assertThrows(IllegalArgumentException.class, () -> SqlLiterals.text("Oracle", "x"));
        assertThrows(IllegalArgumentException.class, () -> SqlLiterals.text(SqlLiterals.POSTGRESQL, null));
    }
}
