package tech.wdata.datasource;

/** How one read-only SELECT ended. */
public enum SelectOutcome {
    /** The database answered and the rows were read within the caps. */
    COMPLETED,
    /** The statement violated the rules, the database answered with an error, or nothing was ever sent. */
    REFUSED,
    /** The driver reported a timeout or a lost connection after sending: the read-only statement has no effect. */
    UNKNOWN
}
