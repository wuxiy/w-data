package tech.wdata.datasource;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.project.ProjectModels.Result;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class DatasourceNullSerializationProbeTest {
    @RestController
    static class Fixture {
        @GetMapping("/probe")
        Result<List<ColumnInfo>> probe() {
            return Result.ok(List.of(
                new ColumnInfo("unknown", "int", 10, 0, false, null, null, 1, null),
                new ColumnInfo("primary", "int", 10, 0, false, null, true, 2, null),
                new ColumnInfo("other", "int", 10, 0, false, null, false, 3, null)));
        }
    }

    @Test
    void defaultSpringMvcSerializesNullableBooleanExplicitly() throws Exception {
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new Fixture()).build();
        String json = mvc.perform(get("/probe")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        assertTrue(json.contains("\"primaryKey\":null"));
        assertTrue(json.contains("\"primaryKey\":true"));
        assertTrue(json.contains("\"primaryKey\":false"));
    }
}
