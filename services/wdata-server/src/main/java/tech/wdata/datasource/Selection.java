package tech.wdata.datasource;

import java.util.List;

/** The columns and rows of a completed SELECT, with the caps the datasource domain enforced. */
public record Selection(List<SelectionColumn> columns, List<List<String>> rows, boolean truncated) {

    /** One column of the result, by label and driver-reported type name. */
    public record SelectionColumn(String name, String type) {}
}
