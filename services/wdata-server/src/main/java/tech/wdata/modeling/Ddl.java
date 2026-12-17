package tech.wdata.modeling;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.modeling.ModelingModels.ModelColumn;

/**
 * The one CREATE TABLE statement a model becomes in Doris. Everything here is derived from the model's
 * columns; no user-supplied SQL is ever executed. Identifiers are restricted to what Doris and the
 * datasource domain's statement guard both accept.
 */
final class Ddl {
    private Ddl() {}

    /** A Doris identifier as the datasource domain's guard accepts it. */
    private static final java.util.regex.Pattern IDENTIFIER =
        java.util.regex.Pattern.compile("[A-Za-z_][A-Za-z0-9_]{0,62}");

    /** The enabled columns in Doris order: the primary-key columns first, then the rest by sort order. */
    static List<ModelColumn> ordered(List<ModelColumn> columns) {
        List<ModelColumn> keys = new ArrayList<>();
        List<ModelColumn> others = new ArrayList<>();
        for (ModelColumn column : columns) {
            if ("1".equals(column.validFlag()) && !"1".equals(column.pkFlag())) others.add(column);
            else if ("1".equals(column.validFlag())) keys.add(column);
        }
        // The caller passes the columns already ordered by sort order and id.
        if (keys.isEmpty() && !others.isEmpty()) keys.add(others.remove(0));
        if (keys.isEmpty()) throw bad("模型没有启用的字段，无法生成建表语句");
        List<ModelColumn> out = new ArrayList<>(keys);
        out.addAll(others);
        return out;
    }

    /** The Doris type of one model column, from the data-element type dictionary. */
    static String dorisType(ModelColumn column) {
        String type = column.columnType().toUpperCase(Locale.ROOT);
        Integer length = column.columnLength();
        Integer scale = column.columnScale();
        return switch (type) {
            case "TINYINT" -> "TINYINT";
            case "INTEGER" -> "INT";
            case "BIGINT" -> "BIGINT";
            case "DECIMAL", "NUMERIC" -> "DECIMAL(" + bound(length, 38, 18) + "," + bound(scale, 18, 2) + ")";
            case "NUMBER" -> "DECIMAL(" + bound(length, 38, 18) + "," + bound(scale, 18, 6) + ")";
            case "FLOAT" -> "FLOAT";
            case "DOUBLE" -> "DOUBLE";
            case "CHAR" -> "CHAR(" + bound(length, 255, 1) + ")";
            case "VARCHAR", "VARCHAR2" -> "VARCHAR(" + bound(length, 65533, 255) + ")";
            case "TEXT" -> "STRING";
            case "DATE" -> "DATE";
            case "TIMESTAMP", "DATETIME" -> "DATETIME";
            default -> throw bad("字段类型无效");
        };
    }

    private static int bound(Integer value, int max, int fallback) {
        int resolved = value == null ? fallback : value;
        return Math.min(Math.max(resolved, 0), max);
    }

    /** One statement creating {@code table} in {@code database}; a duplicate-key table spread on its key. */
    static String generate(String database, String table, List<ModelColumn> sortedColumns) {
        if (!IDENTIFIER.matcher(database).matches() || !IDENTIFIER.matcher(table).matches()) {
            throw bad("模型编码只能由字母、数字和下划线组成，且以字母或下划线开头，才能用作 Doris 表名");
        }
        List<ModelColumn> columns = ordered(sortedColumns);
        List<String> definitions = new ArrayList<>();
        for (ModelColumn column : columns) {
            if (!IDENTIFIER.matcher(column.engName()).matches()) {
                throw bad("字段「" + column.engName() + "」的名称只能由字母、数字和下划线组成，才能用作 Doris 列名");
            }
            String comment = comment(column.cnName());
            definitions.add("  `" + column.engName() + "` " + dorisType(column) + nullable(column)
                + (comment.isEmpty() ? "" : " COMMENT \"" + comment + "\""));
        }
        String key = columns.get(0).engName();
        return "CREATE TABLE `" + database + "`.`" + table + "` (\n" + String.join(",\n", definitions)
            + "\n) ENGINE=OLAP\nDUPLICATE KEY(`" + key + "`)\nDISTRIBUTED BY HASH(`" + key + "`) BUCKETS 1\n"
            + "PROPERTIES (\"replication_num\" = \"1\")";
    }

    private static String nullable(ModelColumn column) {
        // Doris requires key columns to be NOT NULL.
        return "1".equals(column.requiredFlag()) || "1".equals(column.pkFlag()) ? " NOT NULL" : " NULL";
    }

    /** The column comment: control characters dropped and the two characters Doris quotes escaped. */
    private static String comment(String cnName) {
        if (cnName == null) return "";
        StringBuilder out = new StringBuilder();
        for (char c : cnName.strip().toCharArray()) {
            if (Character.isISOControl(c)) continue;
            if (c == '"' || c == '\\') out.append('\\');
            out.append(c);
            if (out.length() > 180) break;
        }
        return out.toString();
    }

    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
