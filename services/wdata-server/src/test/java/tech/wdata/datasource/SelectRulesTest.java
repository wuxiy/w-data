package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

/**
 * The statement and fragment rules of the read-only query entry, on plain text: the rules must
 * refuse every write shape and never punish a keyword that only lives in a comment or a literal.
 */
class SelectRulesTest {

    private static ResponseStatusException bad(Runnable action) {
        return assertThrows(ResponseStatusException.class, action::run);
    }

    private static void refused(String statement) {
        assertEquals(400, bad(() -> SelectRules.requireQueryStatement(statement)).getStatusCode().value());
    }

    private static void accepted(String statement) {
        assertEquals(statement.strip(), SelectRules.requireQueryStatement(statement));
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

    private static void assertFragmentOk(String fragment) {
        SelectRules.requireFilterFragment(fragment);
    }

    private static int fragmentStatus(String fragment) {
        return bad(() -> SelectRules.requireFilterFragment(fragment)).getStatusCode().value();
    }
}
