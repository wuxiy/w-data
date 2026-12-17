package tech.wdata.modeling;

import java.util.List;
import java.util.Locale;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import tech.wdata.security.IdentityClient.Principal;

/**
 * qData's YouBian hierarchical code, shared by the theme-domain and business-category trees: a root is
 * "A01", a child appends "A01", a sibling increments the last letter-and-number pair, and "Z99" spills
 * into a new segment. {@code table} is always a compile-time constant of this package, never request input.
 */
final class HierarchyCodes {
    private HierarchyCodes() {}

    /** The code of the sibling that follows {@code code}. */
    static String nextSibling(String code) {
        String prefix = code.substring(0, code.length() - 3);
        char letter = code.charAt(code.length() - 3);
        int number = Integer.parseInt(code.substring(code.length() - 2));
        if (number == 99) {
            if (letter == 'Z') return code + "A01";
            return prefix + (char) (letter + 1) + "01";
        }
        return prefix + letter + String.format(Locale.ROOT, "%02d", number + 1);
    }

    /** The code of a new node under {@code parentId}: the next sibling, or the parent's code plus "A01". */
    static String next(NamedParameterJdbcTemplate jdbc, Principal principal, String table, long parentId,
        String notFound) {
        List<String> siblings = jdbc.queryForList("SELECT code FROM " + table + " WHERE tenant_id=:tenant "
            + "AND parent_id=:parent AND del_flag='0' AND code <> '' ORDER BY code DESC LIMIT 1",
            ModelingSupport.args(principal).addValue("parent", parentId), String.class);
        if (!siblings.isEmpty()) return nextSibling(siblings.get(0));
        if (parentId == 0) return "A01";
        List<String> parent = jdbc.queryForList("SELECT code FROM " + table + " WHERE tenant_id=:tenant "
            + "AND id=:id AND del_flag='0'", ModelingSupport.args(principal).addValue("id", parentId), String.class);
        if (parent.isEmpty()) throw ModelingSupport.notFound(notFound);
        return parent.get(0) + "A01";
    }

    /** Whether {@code candidateId} lies below {@code ancestorId}; walks up with a cycle-safe bound. */
    static boolean isDescendant(NamedParameterJdbcTemplate jdbc, Principal principal, String table,
        long ancestorId, long candidateId) {
        long current = candidateId;
        for (int depth = 0; depth < 64 && current != 0; depth++) {
            List<Long> parents = jdbc.queryForList("SELECT parent_id FROM " + table + " WHERE tenant_id=:tenant "
                + "AND id=:id AND del_flag='0'", ModelingSupport.args(principal).addValue("id", current), Long.class);
            if (parents.isEmpty()) return false;
            if (parents.get(0) == ancestorId) return true;
            current = parents.get(0);
        }
        return false;
    }

    /** After a parent change the subtree codes are rebuilt level by level, order kept by id. */
    static void renameSubtree(NamedParameterJdbcTemplate jdbc, Principal principal, String table,
        long parentId, String parentCode) {
        List<Long> childIds = jdbc.queryForList("SELECT id FROM " + table + " WHERE tenant_id=:tenant "
            + "AND parent_id=:parent AND del_flag='0' ORDER BY id",
            ModelingSupport.args(principal).addValue("parent", parentId), Long.class);
        String previous = null;
        for (Long childId : childIds) {
            String childCode = previous == null ? parentCode + "A01" : nextSibling(previous);
            jdbc.update("UPDATE " + table + " SET code=:code, update_by=:actor, updater_id=:user, "
                + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
                ModelingSupport.args(principal).addValue("id", childId).addValue("code", childCode));
            renameSubtree(jdbc, principal, table, childId, childCode);
            previous = childCode;
        }
    }

    /** Enabling needs an enabled parent; a missing parent was already refused by the caller. */
    static void requireEnabledParent(NamedParameterJdbcTemplate jdbc, Principal principal, String table,
        long parentId, String message) {
        if (parentId == 0) return;
        List<String> flags = jdbc.queryForList("SELECT valid_flag FROM " + table + " WHERE tenant_id=:tenant "
            + "AND id=:id AND del_flag='0'", ModelingSupport.args(principal).addValue("id", parentId), String.class);
        if (!flags.isEmpty() && "0".equals(flags.get(0))) throw ModelingSupport.conflict(message);
    }

    /**
     * Disabling cascades to every descendant: codes are prefixes of the node's code. The node itself has
     * already been switched off by the caller.
     */
    static void disableDescendants(NamedParameterJdbcTemplate jdbc, Principal principal, String table,
        long id, String code) {
        jdbc.update("UPDATE " + table + " SET valid_flag='0',update_by=:actor,updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND del_flag='0' AND id<>:id AND code LIKE :prefix",
            ModelingSupport.args(principal).addValue("id", id).addValue("prefix", code + "%"));
    }
}
