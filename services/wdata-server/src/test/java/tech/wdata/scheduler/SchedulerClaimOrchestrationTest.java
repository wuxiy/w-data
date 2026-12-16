package tech.wdata.scheduler;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.linkage.ProjectLinkTargets;
import tech.wdata.linkage.ProjectLinkTargets.Held;
import tech.wdata.scheduler.SchedulerProjectSynchronizer.Attempt;

/** Both stores are stand-ins: this pins the order of the claim walk only, not any locking. */
class SchedulerClaimOrchestrationTest {
    private static final Optional<Held> HELD = Optional.of(new Held(null));

    private final JdbcSchedulerProjectLinks links = mock(JdbcSchedulerProjectLinks.class);
    private final ProjectLinkTargets targets = mock(ProjectLinkTargets.class);
    private final SchedulerProjectGateway gateway = mock(SchedulerProjectGateway.class);
    private final SchedulerProjectSynchronizer sync = new SchedulerProjectSynchronizer(links, targets,
        new TransactionTemplate(mock(PlatformTransactionManager.class)), gateway);
    private final Attempt first = new Attempt(7, 1, UUID.randomUUID(), UUID.randomUUID());
    private final Attempt second = new Attempt(7, 2, UUID.randomUUID(), UUID.randomUUID());

    @BeforeEach
    void candidates() {
        when(gateway.targetId()).thenReturn("test-ds");
        when(links.pending()).thenReturn(List.of(first, second));
    }

    @Test
    void claimPendingWalksTheCandidatesInOrderAndStopsAtTheFirstOneItClaims() {
        // The first candidate's project row is locked by us but its row was claimed meanwhile: move on.
        when(targets.tryLockActiveCode(7, 1)).thenReturn(HELD);
        when(targets.tryLockActiveCode(7, 2)).thenReturn(HELD);
        when(links.markUnknown(first, "test-ds")).thenReturn(0);
        when(links.markUnknown(second, "test-ds")).thenReturn(1);
        assertEquals(second, sync.claimPending());
        InOrder order = inOrder(targets, links);
        order.verify(links).pending();
        order.verify(targets).tryLockActiveCode(7, 1);
        order.verify(links).markUnknown(first, "test-ds");
        order.verify(targets).tryLockActiveCode(7, 2);
        order.verify(links).markUnknown(second, "test-ds");
        verifyNoMoreInteractions(targets, links);

        // No project row can be locked: nothing is claimed and no association row is touched.
        clearInvocations(targets, links);
        when(targets.tryLockActiveCode(7, 1)).thenReturn(Optional.empty());
        when(targets.tryLockActiveCode(7, 2)).thenReturn(Optional.empty());
        assertNull(sync.claimPending());
        verify(targets).tryLockActiveCode(7, 1);
        verify(targets).tryLockActiveCode(7, 2);
        verify(links, never()).markUnknown(any(), any());

        // The first candidate is claimed straight away: the second is never tried.
        clearInvocations(targets, links);
        when(targets.tryLockActiveCode(7, 1)).thenReturn(HELD);
        when(links.markUnknown(first, "test-ds")).thenReturn(1);
        assertEquals(first, sync.claimPending());
        verify(targets, never()).tryLockActiveCode(7, 2);
        verify(links, never()).markUnknown(eq(second), any());
    }
}
