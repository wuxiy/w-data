package tech.wdata.datasource;

/** One read-only SELECT: completed rows, a refusal reason, or an unknown end. */
public record SelectExecution(SelectOutcome outcome, Selection selection, String reason, Integer vendorCode) {

    static SelectExecution refused(String reason) {
        return new SelectExecution(SelectOutcome.REFUSED, null, reason, null);
    }

    static SelectExecution refused(String reason, Integer vendorCode) {
        return new SelectExecution(SelectOutcome.REFUSED, null, reason, vendorCode);
    }

    static SelectExecution unknown(String reason) {
        return new SelectExecution(SelectOutcome.UNKNOWN, null, reason, null);
    }
}
