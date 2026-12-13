package tech.wdata.datasource;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

public final class DatasourceModels {
    private DatasourceModels() {}

    /** Password is write-only; id is used only when testing an edit. */
    public record Input(
        @Pattern(regexp = "[0-9]{1,19}") String id,
        @NotBlank @Size(max = 128) String datasourceName,
        @NotBlank @Pattern(regexp = "PostgreSQL|Doris") String datasourceType,
        @NotBlank @Size(max = 253) String ip,
        @NotNull @Min(1) @Max(65535) Integer port,
        @NotBlank @Size(max = 63) String database,
        @NotBlank @Size(max = 63) String schema,
        @NotBlank @Size(max = 128) String username,
        @Size(max = 1024) String password,
        @NotBlank @Pattern(regexp = "disable|require|verify-full") String sslMode,
        @NotBlank @Size(max = 512) String description,
        @Size(max = 512) String remark,
        @NotBlank @Pattern(regexp = "[01]") String validFlag,
        @NotNull @Size(max = 100) List<@NotBlank @Pattern(regexp = "[0-9]{1,19}") String> projectIds) {
        @Override public String toString() { return "DatasourceInput[redacted]"; }
    }

    public record Datasource(String id, String datasourceName, String datasourceType,
        String ip, int port, String database, String schema, String username, String sslMode,
        String description, String remark, String validFlag, List<String> projectIds,
        boolean hasPassword, String createBy, Instant createTime, String updateBy, Instant updateTime) {}

    public record StatusInput(@NotBlank @Pattern(regexp = "[01]") String validFlag) {}

    public record Id(String id) {}
    public record Page<T>(List<T> list, long total) {}
    public record ListQuery(String name, String type, String ip, String port, String description,
        String createTime, String ids, int page, int size, String sort) {}
}
