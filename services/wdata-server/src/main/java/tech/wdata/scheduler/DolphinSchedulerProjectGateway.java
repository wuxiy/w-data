package tech.wdata.scheduler;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;

/** DolphinScheduler 3.4.3 project API, using one explicitly configured service identity. */
@Component
@ConditionalOnProperty(name = "wdata.scheduler.enabled", havingValue = "true")
public class DolphinSchedulerProjectGateway implements SchedulerProjectGateway {
    private static final int PAGE_SIZE = 100;
    private static final int MAX_RESULTS = 2000;
    private final RestClient client;
    private final String token;
    private final String targetId;

    public DolphinSchedulerProjectGateway(@Value("${wdata.scheduler.base-url:}") String url,
        @Value("${wdata.scheduler.token:}") String token,
        @Value("${wdata.scheduler.target-id:}") String targetId) {
        URI base = URI.create(url);
        if (base.getScheme() == null || !Set.of("http", "https").contains(base.getScheme()) || base.getHost() == null
            || base.getUserInfo() != null || base.getQuery() != null || base.getFragment() != null
            || token == null || token.isBlank() || token.contains("\n") || token.contains("\r")
            || targetId == null || !targetId.matches("[A-Za-z0-9_-]{1,64}")) {
            throw new IllegalArgumentException("Invalid DolphinScheduler configuration");
        }
        this.token = token;
        this.targetId = targetId;
        HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NEVER).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(Duration.ofSeconds(8));
        this.client = RestClient.builder().baseUrl(base.toString()).requestFactory(factory).build();
    }

    @Override
    public String targetId() { return targetId; }

    @Override
    public void checkAvailable() {
        find("wd-healthcheck-238c35b7f56b4a0b");
    }

    @Override
    public RemoteProject create(String name, String marker) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("projectName", name);
        form.add("description", marker);
        ProjectResponse reply = client.post().uri("/projects").header("token", token)
            .contentType(MediaType.APPLICATION_FORM_URLENCODED).body(form).retrieve().body(ProjectResponse.class);
        if (reply == null || reply.code() == null || reply.code() != 0 || reply.data() == null) {
            throw new RemoteFailure();
        }
        return remote(reply.data());
    }

    @Override
    public RemoteProject get(String code) {
        long numericCode = positiveCode(code);
        ProjectResponse reply = client.get().uri("/projects/{code}", numericCode).header("token", token)
            .retrieve().body(ProjectResponse.class);
        if (reply == null || reply.code() == null || reply.code() != 0 || reply.data() == null) {
            throw new RemoteFailure();
        }
        return remote(reply.data());
    }

    @Override
    public List<RemoteProject> find(String name) {
        List<RemoteProject> matches = new ArrayList<>();
        int total = -1;
        int seen = 0;
        for (int page = 1; page <= (MAX_RESULTS / PAGE_SIZE); page++) {
            final int pageNumber = page;
            PageResponse reply = client.get().uri(b -> b.path("/projects")
                .queryParam("pageNo", pageNumber).queryParam("pageSize", PAGE_SIZE)
                .queryParam("searchVal", name).build()).header("token", token)
                .retrieve().body(PageResponse.class);
            if (reply == null || reply.code() == null || reply.code() != 0 || reply.data() == null
                || reply.data().total() == null || reply.data().totalList() == null
                || reply.data().currentPage() == null || reply.data().currentPage() != page
                || reply.data().total() < 0 || reply.data().total() > MAX_RESULTS
                || reply.data().totalList().size() > PAGE_SIZE) {
                throw new RemoteFailure();
            }
            if (total == -1) total = reply.data().total();
            if (reply.data().total() != total) throw new RemoteFailure();
            for (ProjectData value : reply.data().totalList()) {
                if (value == null || value.name() == null) throw new RemoteFailure();
                if (name.equals(value.name())) matches.add(remote(value));
            }
            seen += reply.data().totalList().size();
            if (seen == total) return List.copyOf(matches);
            if (seen > total || reply.data().totalList().isEmpty()) throw new RemoteFailure();
        }
        throw new RemoteFailure();
    }

    private static RemoteProject remote(ProjectData value) {
        if (value == null || value.name() == null || value.description() == null) throw new RemoteFailure();
        return new RemoteProject(Long.toString(positiveCode(value.code())), value.name(), value.description());
    }

    private static long positiveCode(String value) {
        try {
            long parsed = Long.parseLong(value);
            if (parsed > 0) return parsed;
        } catch (NumberFormatException | NullPointerException ignored) {
            // An unrecognised response cannot establish ownership of a remote project.
        }
        throw new RemoteFailure();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record ProjectResponse(Integer code, ProjectData data) {}
    @JsonIgnoreProperties(ignoreUnknown = true)
    private record PageResponse(Integer code, PageData data) {}
    @JsonIgnoreProperties(ignoreUnknown = true)
    private record PageData(Integer total, Integer currentPage, List<ProjectData> totalList) {}
    @JsonIgnoreProperties(ignoreUnknown = true)
    private record ProjectData(String code, String name, String description) {}

    static class RemoteFailure extends RuntimeException {}
}
