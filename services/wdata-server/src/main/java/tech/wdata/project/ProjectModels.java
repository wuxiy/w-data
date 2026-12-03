package tech.wdata.project;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

public final class ProjectModels {
    private ProjectModels() {}

    public record ProjectInput(
        @NotBlank @Size(max = 128) String name,
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String managerId,
        @Size(max = 512) String description,
        @NotBlank @Pattern(regexp = "[01]") String validFlag,
        @Size(max = 512) String remark) {}

    public record MemberInput(@NotBlank @Pattern(regexp = "[0-9]{1,19}") String userId) {}
    public record StatusInput(@NotBlank @Pattern(regexp = "[01]") String validFlag) {}

    public record Project(String id, String name, String managerId, String description,
        String validFlag, String remark, String code, String createBy, Instant createTime,
        String updateBy, Instant updateTime, List<String> permissions, String schedulerStatus,
        boolean schedulerCanRecheck) {}

    public record Member(String id, String projectId, String userId, String validFlag,
        String createBy, Instant createTime, List<RoleRef> roles) {}

    public record RoleRef(String id, String name, String code) {}
    public record ProjectRole(String id, String name, String code, int sort, String status,
        String description, List<String> permissions, boolean system) {}
    public record ProjectPermission(String code, String label, String group) {}
    public record RoleInput(
        @NotBlank @Size(max = 30) String name,
        @NotBlank @Pattern(regexp = "[A-Za-z][A-Za-z0-9_]{1,63}") String code,
        @Min(1) int sort,
        @NotBlank @Pattern(regexp = "[01]") String status,
        @Size(max = 500) String description,
        @NotNull @Size(max = 100) List<@NotBlank @Size(max = 100) String> permissions) {}
    public record MemberRolesInput(
        @NotNull @Size(max = 100) List<@NotBlank @Pattern(regexp = "[0-9]{1,19}") String> roleIds) {}

    public record Page<T>(List<T> list, long total) {}
    public record Id(String id) {}
    public record Result<T>(boolean success, String code, String msg, T data) {
        public static <T> Result<T> ok(T value) { return new Result<>(true, "0", "成功", value); }
    }
}
