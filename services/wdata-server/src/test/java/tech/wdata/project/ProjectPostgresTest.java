package tech.wdata.project;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.linkage.SchedulerProjectLinks;
import tech.wdata.project.ProjectModels.ProjectInput;
import tech.wdata.scheduler.JdbcSchedulerProjectLinks;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ProjectPostgresTest {
    private final long tenant = Math.abs(System.nanoTime());
    private NamedParameterJdbcTemplate jdbc;
    private ProjectService service;
    private Principal manager;
    private Principal member;

    @BeforeEach
    void setUp() {
        DriverManagerDataSource dataSource = new DriverManagerDataSource(
            System.getenv("WDATA_TEST_DB_URL"), System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(dataSource);
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(invocation -> {
            long id = invocation.getArgument(1);
            return new Person(Long.toString(id), "user", "User", null);
        });
        SchedulerProjectLinks links = new JdbcSchedulerProjectLinks(jdbc);
        ProjectAccess access = new ProjectAccess(jdbc, links);
        service = new ProjectService(jdbc, identity, access, new ProjectRoleService(jdbc, access, identity), links);
        Set<String> permissions = Set.of("att:project:add", "att:project:list", "att:project:query",
            "att:project:edit", "att:project:remove", "att:projectUserRel:list",
            "att:project:project:add", "att:projectUserRel:remove");
        manager = principal(11, tenant, permissions);
        member = principal(22, tenant, permissions);
    }

    @AfterEach
    void cleanUp() {
        var args = new MapSqlParameterSource("tenant", tenant);
        jdbc.update("DELETE FROM att_project_user_rel WHERE tenant_id=:tenant", args);
        jdbc.update("DELETE FROM att_project WHERE tenant_id=:tenant", args);
    }

    @Test
    void membershipAndTenantBoundariesRemainEnforcedAcrossChanges() {
        long id = Long.parseLong(service.create(manager,
            new ProjectInput("A_测试", "11", "description", "1", "remark")));
        assertEquals(1, service.members(manager, id).size());
        assertEquals(1, service.list(manager, "_", null, 1, 10, false).total());
        assertEquals(0, service.list(member, null, null, 1, 10, true).total());
        assertEquals(404, assertThrows(ResponseStatusException.class,
            () -> service.get(member, id)).getStatusCode().value());
        service.addMember(manager, id, 22);
        assertEquals(0, service.list(member, null, null, 1, 10, true).total());
        service.changeStatus(manager, id, "0");
        assertEquals(0, service.list(member, null, null, 1, 10, true).total());
        service.changeStatus(manager, id, "1");
        assertEquals(0, service.list(member, null, null, 1, 10, true).total());
        assertEquals(404, assertThrows(ResponseStatusException.class,
            () -> service.get(principal(22, tenant + 1, member.permissions()), id))
            .getStatusCode().value());
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
            "INSERT INTO att_project_user_rel(tenant_id,project_id,user_id) VALUES(:tenant,:id,33)",
            new MapSqlParameterSource("tenant", tenant + 1).addValue("id", id)));
        assertEquals(409, assertThrows(ResponseStatusException.class,
            () -> service.removeMember(manager, id, 11)).getStatusCode().value());
        assertEquals(409, assertThrows(ResponseStatusException.class,
            () -> service.delete(manager, id)).getStatusCode().value());
        service.removeMember(manager, id, 22);
        assertEquals(0, service.list(member, null, null, 1, 10, true).total());
        assertEquals(403, assertThrows(ResponseStatusException.class,
            () -> service.list(principal(11, tenant, Set.of()), null, null, 1, 10, false))
            .getStatusCode().value());
        service.delete(manager, id);
        assertEquals(0, service.list(manager, null, null, 1, 10, true).total());
    }

    private static Principal principal(long user, long tenantId, Set<String> permissions) {
        return new Principal(user, tenantId, "tester", false, permissions, "Bearer test", Long.toString(tenantId));
    }
}
