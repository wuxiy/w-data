package tech.wdata.project;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * 无门控、不连库：把 {@link ProjectRoleService} 的目录权限常量与 Admin 覆盖层
 * requireDirectoryPermission 方法体里的字符串字面量做双向集合相等与个数相等比对，
 * 名单改动而两边没有一起改时此测试失败（写法照前端 apps/web/tests/datasource-directory-permissions.test.ts）。
 */
class DirectoryPermissionMirrorTest {
    private static final Pattern STRING_LITERAL = Pattern.compile("\"([^\"]*)\"");

    /** 从 user.dir 逐级向上找到含 integrations 的仓库根（隔离运行器从 services/wdata-server 启动 mvn）。 */
    private static Path repoRoot() {
        for (Path dir = Path.of(System.getProperty("user.dir")).toAbsolutePath(); dir != null; dir = dir.getParent()) {
            if (Files.isDirectory(dir.resolve("integrations"))) {
                return dir;
            }
        }
        throw new AssertionError("没有向上找到含 integrations 目录的仓库根");
    }

    private static String requireDirectoryPermissionBody() {
        Path controller = repoRoot().resolve("integrations/continew-admin/overlay/continew-server/src/main/java"
            + "/top/continew/admin/wdata/WdataIdentityController.java");
        String source;
        try {
            source = Files.readString(controller);
        } catch (IOException ex) {
            throw new AssertionError("读取覆盖层控制器失败: " + controller, ex);
        }
        int begin = source.indexOf("private static void requireDirectoryPermission");
        assertTrue(begin > -1, "源码里没有 requireDirectoryPermission");
        int open = source.indexOf('{', begin);
        assertTrue(open > -1, "requireDirectoryPermission 没有方法体");
        int depth = 0;
        for (int index = open; index < source.length(); index++) {
            char current = source.charAt(index);
            if (current == '{') {
                depth++;
            } else if (current == '}') {
                depth--;
                if (depth == 0) {
                    return source.substring(open, index + 1);
                }
            }
        }
        throw new AssertionError("requireDirectoryPermission 方法体没有闭合");
    }

    @Test
    void directoryPermissionCodesMirrorTheOverlayWhitelist() {
        List<String> literals = new ArrayList<>();
        Matcher matcher = STRING_LITERAL.matcher(requireDirectoryPermissionBody());
        while (matcher.find()) {
            if (!"*:*:*".equals(matcher.group(1))) {
                literals.add(matcher.group(1));
            }
        }
        // 双向集合相等：任一侧多出或缺失一个权限码都失败；个数相等再拦住同一侧的重复项。
        assertEquals(new HashSet<>(literals),
            new HashSet<>(ProjectRoleService.DIRECTORY_PERMISSION_CODES));
        assertEquals(literals.size(), ProjectRoleService.DIRECTORY_PERMISSION_CODES.size());
    }

    @Test
    void directoryPermissionCodesNeverContainTheSuperAdminWildcard() {
        assertFalse(ProjectRoleService.DIRECTORY_PERMISSION_CODES.contains("*:*:*"));
        assertThrows(UnsupportedOperationException.class,
            () -> ProjectRoleService.DIRECTORY_PERMISSION_CODES.add("att:project:query"));
    }
}
