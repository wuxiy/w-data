package tech.wdata.scheduler;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.Mockito.mock;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.core.env.MapPropertySource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.linkage.ProjectLinkTargets;
import tech.wdata.linkage.SchedulerProjectLinks;

class SchedulerWiringTest {
    @Test
    void linkStoreIsWiredWhileTheSynchronizerWaitsForTheIntegration() {
        try (var context = new AnnotationConfigApplicationContext()) {
            context.getEnvironment().getPropertySources()
                .addFirst(new MapPropertySource("test", Map.of("wdata.scheduler.enabled", "false")));
            context.registerBean(NamedParameterJdbcTemplate.class, () -> mock(NamedParameterJdbcTemplate.class));
            context.registerBean(TransactionTemplate.class, () -> mock(TransactionTemplate.class));
            context.registerBean(SchedulerProjectGateway.class, () -> mock(SchedulerProjectGateway.class));
            context.registerBean(ProjectLinkTargets.class, () -> mock(ProjectLinkTargets.class));
            context.register(JdbcSchedulerProjectLinks.class, SchedulerProjectSynchronizer.class);
            context.refresh();
            assertNotNull(context.getBean(SchedulerProjectLinks.class));
            assertEquals(0, context.getBeanNamesForType(SchedulerProjectSynchronizer.class).length);
        }
    }
}
