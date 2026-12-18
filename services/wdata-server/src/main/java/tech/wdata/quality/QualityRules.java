package tech.wdata.quality;

import java.util.List;
import java.util.Set;

/** The seven rule types, keyed as qData's front-end registry keys them. */
final class QualityRules {
    /** qData's registry keys, in the wizard's order. */
    static final List<String> TYPES = List.of("DECIMAL_PRECISION_VALIDATION", "CHARACTER_VALIDATION",
        "LENGTH_VALIDATION", "NUMERIC_RANGE_VALIDATION", "ENUM_VALIDATION", "GROUP_FIELD_COMPLETENESS",
        "TIME_ORDER_VALIDATION");

    private static final Set<String> SUPPORTED = Set.copyOf(TYPES);

    private QualityRules() {}

    static boolean supported(String type) {
        return type != null && SUPPORTED.contains(type);
    }
}
