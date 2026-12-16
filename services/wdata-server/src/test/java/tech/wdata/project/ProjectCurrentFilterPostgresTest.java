package tech.wdata.project;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.linkage.SchedulerProjectLinks;
import tech.wdata.project.ProjectModels.Project;
import tech.wdata.project.ProjectModels.ProjectInput;
import tech.wdata.project.ProjectModels.RoleInput;
import tech.wdata.scheduler.JdbcSchedulerProjectLinks;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ProjectCurrentFilterPostgresTest {
    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private ProjectService projects;
    private ProjectRoleService roles;
    private MockMvc mvc;
    private Principal admin;
    private Principal memberWithoutList;

    @BeforeEach
    void setUp() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-project-current-test";
        DriverManagerDataSource dataSource = new DriverManagerDataSource(url,
            System.getenv("WDATA_TEST_DB_USER"), System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(dataSource);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(invocation -> {
            long id = invocation.getArgument(1);
            return new Person(Long.toString(id), "user-" + id, "测试用户" + id, null);
        });
        SchedulerProjectLinks links = new JdbcSchedulerProjectLinks(jdbc);
        ProjectAccess access = new ProjectAccess(jdbc, links);
        roles = new ProjectRoleService(jdbc, access, identity);
        projects = new ProjectService(jdbc, identity, access, roles, links);
        mvc = MockMvcBuilders.standaloneSetup(new ProjectController(projects, roles))
            .setControllerAdvice(new ApiExceptionHandler()).build();
        admin = new Principal(11, tenant, "test-admin", true, Set.of(), "Bearer test", Long.toString(tenant));
        // Ordinary member with only att:project:query — explicitly no att:project:list.
        memberWithoutList = new Principal(22, tenant, "test-member", false, Set.of("att:project:query"),
            "Bearer test", Long.toString(tenant));
    }

    @AfterEach
    void cleanUp() {
        if (jdbc == null) return;
        MapSqlParameterSource args = new MapSqlParameterSource("tenant", tenant);
        jdbc.update("DELETE FROM att_project_user_rel WHERE tenant_id=:tenant", args);
        jdbc.update("DELETE FROM att_project WHERE tenant_id=:tenant", args);
    }

    @Test
    void currentEndpointFiltersByNameAndManagerWhileEnforcingStatusMembershipAndLimits() throws Exception {
        String pAlphaM1 = createProject("检索项目Alpha", "11", "1");
        String pBetaM2 = createProject("检索项目Beta", "33", "1");
        String pOtherM2 = createProject("归档条目Alpha", "33", "1");
        String pDisabled = createProject("检索项目已停用", "11", "0");
        String pNonMember = createProject("检索项目非成员", "11", "1");
        String pMemberNoRole = createProject("检索项目无权限", "11", "1");

        grantQueryMember(pAlphaM1, 22);
        grantQueryMember(pBetaM2, 22);
        grantQueryMember(pOtherM2, 22);
        grantQueryMember(pDisabled, 22);
        inTx(() -> projects.addMember(admin, Long.parseLong(pMemberNoRole), 22));

        // Member without att:project:list cannot call GET /wdata/projects, but can call /current.
        mvc.perform(get("/wdata/projects").requestAttr(IdentityFilter.PRINCIPAL, memberWithoutList))
            .andExpect(status().isForbidden());

        List<String> baselineIds = projects.list(memberWithoutList, null, null, 1, 100, true)
            .list().stream().map(Project::id).toList();
        assertEquals(List.of(pOtherM2, pBetaM2, pAlphaM1), baselineIds);

        // No filter parameters: identical result to pre-change behavior (enabled + member with query role).
        mvc.perform(get("/wdata/projects/current").requestAttr(IdentityFilter.PRINCIPAL, memberWithoutList))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.data.total").value(3))
            .andExpect(jsonPath("$.data.list[*].id", contains(pOtherM2, pBetaM2, pAlphaM1)));

        // Filter by name: excludes non-matching, disabled, non-member, and ungranted member.
        mvc.perform(get("/wdata/projects/current")
                .param("name", "检索项目")
                .requestAttr(IdentityFilter.PRINCIPAL, memberWithoutList))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.total").value(2))
            .andExpect(jsonPath("$.data.list[*].id", contains(pBetaM2, pAlphaM1)));

        // Filter by managerId: only projects managed by the specified manager.
        mvc.perform(get("/wdata/projects/current")
                .param("managerId", "33")
                .requestAttr(IdentityFilter.PRINCIPAL, memberWithoutList))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.total").value(2))
            .andExpect(jsonPath("$.data.list[*].id", contains(pOtherM2, pBetaM2)));

        mvc.perform(get("/wdata/projects/current")
                .param("managerId", "11")
                .requestAttr(IdentityFilter.PRINCIPAL, memberWithoutList))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.total").value(1))
            .andExpect(jsonPath("$.data.list[*].id", contains(pAlphaM1)));

        // Combined name + managerId filters.
        mvc.perform(get("/wdata/projects/current")
                .param("name", "检索项目")
                .param("managerId", "33")
                .requestAttr(IdentityFilter.PRINCIPAL, memberWithoutList))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.total").value(1))
            .andExpect(jsonPath("$.data.list[*].id", contains(pBetaM2)));

        mvc.perform(get("/wdata/projects/current")
                .param("name", "Alpha")
                .param("managerId", "11")
                .requestAttr(IdentityFilter.PRINCIPAL, memberWithoutList))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.total").value(1))
            .andExpect(jsonPath("$.data.list[*].id", contains(pAlphaM1)));

        // Pagination combined with name filter.
        mvc.perform(get("/wdata/projects/current")
                .param("name", "检索项目")
                .param("page", "1")
                .param("size", "1")
                .requestAttr(IdentityFilter.PRINCIPAL, memberWithoutList))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.total").value(2))
            .andExpect(jsonPath("$.data.list[*].id", contains(pBetaM2)));

        mvc.perform(get("/wdata/projects/current")
                .param("name", "检索项目")
                .param("page", "2")
                .param("size", "1")
                .requestAttr(IdentityFilter.PRINCIPAL, memberWithoutList))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.total").value(2))
            .andExpect(jsonPath("$.data.list[*].id", contains(pAlphaM1)));

        // Blank name leaves list unfiltered.
        mvc.perform(get("/wdata/projects/current")
                .param("name", "   ")
                .requestAttr(IdentityFilter.PRINCIPAL, memberWithoutList))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.total").value(3))
            .andExpect(jsonPath("$.data.list", hasSize(3)));

        // SuperAdmin sees all enabled matching projects in tenant, still excluding disabled.
        mvc.perform(get("/wdata/projects/current")
                .param("name", "检索项目")
                .requestAttr(IdentityFilter.PRINCIPAL, admin))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.total").value(4))
            .andExpect(jsonPath("$.data.list[*].id", contains(pMemberNoRole, pNonMember, pBetaM2, pAlphaM1)));

        // Boundary check on name length: 128 accepted, 129 rejected with 400.
        mvc.perform(get("/wdata/projects/current")
                .param("name", "a".repeat(128))
                .requestAttr(IdentityFilter.PRINCIPAL, memberWithoutList))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.total").value(0));

        mvc.perform(get("/wdata/projects/current")
                .param("name", "a".repeat(129))
                .requestAttr(IdentityFilter.PRINCIPAL, memberWithoutList))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.success").value(false))
            .andExpect(jsonPath("$.code").value("400"))
            .andExpect(jsonPath("$.msg").value("分页或筛选条件无效"));
    }

    private String createProject(String name, String managerId, String validFlag) {
        return inTxResult(() -> projects.create(admin,
            new ProjectInput(name, managerId, "synthetic current filter test", validFlag, null)));
    }

    private void grantQueryMember(String projectId, long userId) {
        long project = Long.parseLong(projectId);
        inTx(() -> {
            projects.addMember(admin, project, userId);
            String roleId = roles.create(admin, project,
                new RoleInput("项目查询", "viewer_current", 2, "0", null, List.of("att:project:query")));
            roles.assign(admin, project, userId, List.of(roleId));
        });
    }

    private <T> T inTxResult(Supplier<T> action) {
        return transactions.execute(status -> action.get());
    }

    private void inTx(Runnable action) {
        transactions.executeWithoutResult(status -> action.run());
    }
}
