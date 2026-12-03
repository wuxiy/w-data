package tech.wdata.scheduler;

import java.util.List;

/** Remote operations only; local state transitions are owned by the coordinator. */
public interface SchedulerProjectGateway {
    record RemoteProject(String code, String name, String description) {}

    String targetId();
    void checkAvailable();
    RemoteProject create(String name, String marker);
    RemoteProject get(String code);
    List<RemoteProject> find(String name);
}
