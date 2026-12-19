package tech.wdata.asset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;
import tech.wdata.asset.AssetModels.QueryResult;
import tech.wdata.datasource.SelectExecution;
import tech.wdata.datasource.SelectOutcome;
import tech.wdata.datasource.Selection;

/**
 * The data query page's answer, flattened from the datasource domain's result: the page reads the
 * columns and the rows of a completed query from the top level, and for the other outcomes only the
 * fixed reason. A test on each side with its own assumed shape once let a mismatch through; the
 * browser suite caught it, and this pins the one shape both sides share.
 */
class AssetQueryResultTest {

    @Test
    void aCompletedQueryCarriesItsColumnsAndRowsOnTopLevel() {
        Selection selection = new Selection(List.of(new Selection.SelectionColumn("id", "bigint")),
            List.of(List.of("1", "x"), java.util.Arrays.asList("2", null)), true);
        QueryResult result = QueryResult.of(new SelectExecution(SelectOutcome.COMPLETED, selection, "查询已完成", null));
        assertEquals("COMPLETED", result.outcome());
        assertEquals(1, result.columns().size());
        assertEquals("id", result.columns().get(0).name());
        assertEquals(2, result.rows().size());
        assertEquals(java.util.Arrays.asList("2", null), result.rows().get(1));
        assertNull(result.rows().get(1).get(1));
        assertTrue(result.truncated());
        assertEquals("查询已完成", result.reason());
    }

    @Test
    void theOtherOutcomesCarryOnlyTheReason() {
        QueryResult refused = QueryResult.of(
            new SelectExecution(SelectOutcome.REFUSED, null, "数据库拒绝了查询（错误代码 42）", 42));
        assertEquals("REFUSED", refused.outcome());
        assertNull(refused.columns());
        assertNull(refused.rows());
        assertFalse(refused.truncated());
        assertEquals("数据库拒绝了查询（错误代码 42）", refused.reason());
        assertEquals(42, refused.vendorCode());

        QueryResult unknown = QueryResult.of(new SelectExecution(SelectOutcome.UNKNOWN, null, "查询超时，结果未知", null));
        assertEquals("UNKNOWN", unknown.outcome());
        assertNull(unknown.columns());
        assertEquals("查询超时，结果未知", unknown.reason());
    }

    @Test
    void aCompletedOutcomeWithoutASelectionIsNotPresentedAsRows() {
        QueryResult empty = QueryResult.of(new SelectExecution(SelectOutcome.COMPLETED, null, "查询已完成", null));
        assertNull(empty.columns());
        assertNull(empty.rows());
        assertFalse(empty.truncated());
    }
}
