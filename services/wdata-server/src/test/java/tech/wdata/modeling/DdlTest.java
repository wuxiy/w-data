package tech.wdata.modeling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceService.ColumnShape;
import tech.wdata.datasource.DatasourceService.TableShape;
import tech.wdata.modeling.ModelingModels.ModelColumn;

/** The statement a model becomes, and how a table is compared with what the statement promised. */
class DdlTest {
    private static ModelColumn column(String name, String type, Integer length, Integer scale, String pk,
        String required, String valid, String cn) {
        return new ModelColumn("1", "1", name, cn, type, length, scale, null, pk, required, 0, null, null, valid,
            null, null, null, null, null);
    }

    @Test
    void thePrimaryKeyLeadsAndTheStatementIsOnePlainCreateTable() {
        List<ModelColumn> sorted = List.of(
            column("amount", "DECIMAL", 10, 2, "0", "0", "1", "金额"),
            column("order_id", "BIGINT", null, null, "1", "1", "1", "订单\"编号\""),
            column("remark", "TEXT", null, null, "0", "0", "1", "备注\\一行"),
            column("created", "DATETIME", null, null, "0", "1", "1", null),
            column("gone", "VARCHAR", 20, null, "0", "0", "0", "停用的字段"));
        String ddl = Ddl.generate("analytics", "dwd_order", sorted);
        assertEquals(String.join("\n",
            "CREATE TABLE `analytics`.`dwd_order` (",
            "  `order_id` BIGINT NOT NULL COMMENT \"订单\\\"编号\\\"\",",
            "  `amount` DECIMAL(10,2) NULL COMMENT \"金额\",",
            "  `remark` STRING NULL COMMENT \"备注\\\\一行\",",
            "  `created` DATETIME NOT NULL",
            ") ENGINE=OLAP",
            "DUPLICATE KEY(`order_id`)",
            "DISTRIBUTED BY HASH(`order_id`) BUCKETS 1",
            "PROPERTIES (\"replication_num\" = \"1\")"), ddl);
        assertFalse(ddl.contains("gone"));
        assertFalse(ddl.contains(";"));
    }

    @Test
    void withoutAPrimaryKeyTheFirstColumnCarriesTheTable() {
        String ddl = Ddl.generate("analytics", "t", List.of(
            column("name", "VARCHAR", null, null, "0", "0", "1", null),
            column("n", "INTEGER", null, null, "0", "0", "1", null)));
        assertTrue(ddl.startsWith("CREATE TABLE `analytics`.`t` (\n  `name` VARCHAR(255) NULL"));
        assertTrue(ddl.contains("DUPLICATE KEY(`name`)"));
        assertTrue(ddl.contains("`n` INT NULL"));
    }

    @Test
    void typesMapOntoDorisAndUnusableIdentifiersAreRefused() {
        assertEquals("TINYINT", Ddl.dorisType(column("a", "TINYINT", null, null, "0", "0", "1", null)));
        assertEquals("DECIMAL(18,2)", Ddl.dorisType(column("a", "NUMERIC", null, null, "0", "0", "1", null)));
        assertEquals("DECIMAL(12,4)", Ddl.dorisType(column("a", "NUMBER", 12, 4, "0", "0", "1", null)));
        assertEquals("CHAR(8)", Ddl.dorisType(column("a", "CHAR", 8, null, "0", "0", "1", null)));
        assertEquals("DATE", Ddl.dorisType(column("a", "DATE", null, null, "0", "0", "1", null)));
        assertEquals("DOUBLE", Ddl.dorisType(column("a", "double", null, null, "0", "0", "1", null)));
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> Ddl.generate("analytics", "dwd$order", List.of(column("id", "BIGINT", null, null, "1", "1", "1", null))))
            .getStatusCode());
        assertThrows(ResponseStatusException.class,
            () -> Ddl.generate("analytics", "t", List.of(column("col-1", "BIGINT", null, null, "1", "1", "1", null))));
        assertThrows(ResponseStatusException.class, () -> Ddl.generate("analytics", "t", List.of()));
        assertThrows(ResponseStatusException.class,
            () -> Ddl.generate("analytics", "t", List.of(column("id", "BIGINT", null, null, "1", "1", "0", null))));
    }

    @Test
    void verificationNamesWhatDiffers() {
        List<ModelColumn> columns = List.of(
            column("id", "BIGINT", null, null, "1", "1", "1", null),
            column("amount", "DECIMAL", 10, 2, "0", "0", "1", null));
        var expected = new java.util.LinkedHashMap<String, String>();
        expected.put("id", "bigint");
        expected.put("amount", "decimal(10,2)");
        assertEquals("", ModelMaterializationService.verify(
            new TableShape(true, List.of(new ColumnShape("id", "Bigint"), new ColumnShape("amount", "DECIMAL(10,2)"))),
            expected));
        String missing = ModelMaterializationService.verify(
            new TableShape(true, List.of(new ColumnShape("amount", "decimal(10,2)"), new ColumnShape("extra", "int"))),
            expected);
        assertEquals("缺少 id；多出 extra", missing);
        assertEquals("类型不同 amount", ModelMaterializationService.verify(
            new TableShape(true, List.of(new ColumnShape("id", "bigint"), new ColumnShape("amount", "varchar(10)"))),
            expected));
        // Case matters for the expected names: Doris keeps column names as written.
        assertFalse(ModelMaterializationService.verify(
            new TableShape(true, List.of(new ColumnShape("ID", "bigint"))), expected).isEmpty());
    }
}
