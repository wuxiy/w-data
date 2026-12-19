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

    /** MySQL reads a double minus followed by anything but whitespace or a control character as two minus signs. */
    @Test
    void twoDashesAreACommentOnlyBeforeWhitespaceAControlCharacterOrTheEnd() {
        refused("SELECT 1--1; DROP TABLE x; --");
        refused("SELECT 1--1) AS wdata_sel; DROP TABLE x; --");
        refused("SELECT 1--\u00a0x\n; DROP TABLE x");
        accepted("SELECT 1 -- comment");
        accepted("SELECT 1 --\n, 2");
        accepted("SELECT 1 --\t, 2");
        accepted("SELECT 1 --\r\n, 2");
        accepted("SELECT 1 --\u0001, 2");
        accepted("SELECT 1 - -1");
        accepted("SELECT 1 - 1");
        assertFragmentRefused("a > 1--1; DROP TABLE x");
        assertFragmentOk("a > 1 -- union\n");
        assertFragmentOk("a > 1 - -1");
    }

    /** PostgreSQL and Doris end a line comment at a carriage return too; after it there is code. */
    @Test
    void aCarriageReturnEndsALineComment() {
        refused("SELECT 1 AS x) AS wdata_sel -- c\r; DROP TABLE x; --'");
        accepted("SELECT 1 -- comment\r\n");
        assertFragmentRefused("a > 1 -- c\r; DROP TABLE x");
    }

    @Test
    void refusesExecutableAndHintCommentsAndCommentsThatNeverClose() {
        refused("SELECT 1 /*! ; DROP TABLE x */ */");
        refused("SELECT /*+ SET_VAR(query_timeout=60) */ 1");
        refused("SELECT 1 /* a");
        refused("SELECT 1 /*");
        // Both engines nest block comments; ending at the first close only leaves more text examined as code.
        accepted("SELECT 1 /* /* nested */ still a comment to PostgreSQL and Doris */");
        assertFragmentRefused("a /*! OR 1=1 */");
        assertFragmentRefused("a /* x");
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
