package tech.wdata;

import static org.junit.jupiter.api.Assertions.assertFalse;

import java.io.IOException;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import tech.wdata.WdataApplication;

/**
 * Guards main-code package boundaries on the compiled classes, so a reference counts whether it is
 * spelled with dots in source or carried with slashes in the constant pool. Test code is not scanned.
 */
class ModuleBoundaryTest {
    @Test
    void projectCodeReachesNeitherTheLinkTableNorTheSchedulerPackage() throws Exception {
        assertNoReference("tech/wdata/project", "wdata_scheduler_project",
            "tech.wdata.scheduler", "tech/wdata/scheduler");
    }

    @Test
    void schedulerCodeReachesNeitherTheProjectTableNorTheProjectPackage() throws Exception {
        assertNoReference("tech/wdata/scheduler", "att_project", "tech.wdata.project", "tech/wdata/project");
    }

    @Test
    void linkageContractStaysPureJavaAndOutsideTheDomainPackages() throws Exception {
        assertNoReference("tech/wdata/linkage", "org.springframework", "org/springframework",
            "java.sql", "java/sql", "javax.sql", "javax/sql",
            "tech.wdata.project", "tech/wdata/project", "tech.wdata.datasource", "tech/wdata/datasource",
            "tech.wdata.scheduler", "tech/wdata/scheduler", "tech.wdata.security", "tech/wdata/security",
            "tech.wdata.modeling", "tech/wdata/modeling", "tech.wdata.metadata", "tech/wdata/metadata",
            "tech.wdata.asset", "tech/wdata/asset");
    }

    @Test
    void lineageEdgeRowsBelongToTheAssetPackageOnly() throws Exception {
        for (String packageName : new String[] {"tech/wdata/project", "tech/wdata/datasource", "tech/wdata/scheduler",
            "tech/wdata/security", "tech/wdata/linkage", "tech/wdata/modeling", "tech/wdata/metadata"}) {
            assertNoReference(packageName, "lineage_edge");
        }
    }

    @Test
    void datasourceAndSecurityCodeNeverTouchTheLinkTable() throws Exception {
        assertNoReference("tech/wdata/datasource", "wdata_scheduler_project");
        assertNoReference("tech/wdata/security", "wdata_scheduler_project");
    }

    @Test
    void modelingCodeStaysOutsideOtherDomainTablesAndTheSchedulerPackage() throws Exception {
        assertNoReference("tech/wdata/modeling", "da_", "att_", "wdata_scheduler_project",
            "tech.wdata.scheduler", "tech/wdata/scheduler");
    }

    @Test
    void metadataCodeStaysOutsideOtherDomainTablesAndDownstreamPackages() throws Exception {
        assertNoReference("tech/wdata/metadata", "dm_", "dp_", "dpp_", "da_asset", "lineage_edge",
            "tech.wdata.scheduler", "tech/wdata/scheduler", "tech.wdata.modeling", "tech/wdata/modeling",
            "tech.wdata.asset", "tech/wdata/asset", "tech.wdata.quality", "tech/wdata/quality",
            "tech.wdata.lineage", "tech/wdata/lineage");
    }

    @Test
    void noBusinessPackageReachesTheModelingPackage() throws Exception {
        for (String packageName : new String[] {"tech/wdata/project", "tech/wdata/datasource",
            "tech/wdata/scheduler", "tech/wdata/security", "tech/wdata/linkage", "tech/wdata/metadata"}) {
            assertNoReference(packageName, "tech.wdata.modeling", "tech/wdata/modeling");
        }
    }

    @Test
    void assetCodeStaysOutsideOtherDomainTablesAndUpstreamPackages() throws Exception {
        assertNoReference("tech/wdata/asset", "dm_", "dp_", "dpp_", "mc_", "att_",
            "wdata_scheduler_project", "tech.wdata.scheduler", "tech/wdata/scheduler",
            "tech.wdata.metadata", "tech/wdata/metadata", "tech.wdata.quality", "tech/wdata/quality");
    }

    @Test
    void qualityCodeStaysOutsideOtherDomainTablesAndTouchesTheAssetPackageOnlyThroughItsService() throws Exception {
        assertNoReference("tech/wdata/quality", "dm_", "dp_", "mc_", "att_", "wdata_scheduler_project",
            "da_asset", "da_datasource", "lineage_edge", "tech.wdata.scheduler", "tech/wdata/scheduler",
            "tech.wdata.metadata", "tech/wdata/metadata", "tech.wdata.modeling", "tech/wdata/modeling");
    }

    @Test
    void noBusinessPackageReachesTheQualityPackage() throws Exception {
        for (String packageName : new String[] {"tech/wdata/project", "tech/wdata/datasource",
            "tech/wdata/scheduler", "tech/wdata/security", "tech/wdata/linkage", "tech/wdata/metadata",
            "tech/wdata/modeling", "tech/wdata/asset"}) {
            assertNoReference(packageName, "tech.wdata.quality", "tech/wdata/quality");
        }
    }

    @Test
    void noBusinessPackageReachesTheAssetPackage() throws Exception {
        for (String packageName : new String[] {"tech/wdata/project", "tech/wdata/datasource",
            "tech/wdata/scheduler", "tech/wdata/security", "tech/wdata/linkage", "tech/wdata/metadata",
            "tech/wdata/modeling"}) {
            assertNoReference(packageName, "tech.wdata.asset", "tech/wdata/asset");
        }
    }

    @Test
    void noBusinessPackageReachesTheMetadataPackage() throws Exception {
        for (String packageName : new String[] {"tech/wdata/project", "tech/wdata/datasource",
            "tech/wdata/scheduler", "tech/wdata/security", "tech/wdata/linkage"}) {
            assertNoReference(packageName, "tech.wdata.metadata", "tech/wdata/metadata");
        }
    }

    private static void assertNoReference(String packageName, String... needles) throws IOException {
        List<Path> classes = compiled(packageName);
        assertFalse(classes.isEmpty(), "no compiled class found under " + packageName);
        for (Path file : classes) {
            // One char per byte keeps every ASCII needle comparable with the raw constant pool.
            String constantPool = new String(Files.readAllBytes(file), StandardCharsets.ISO_8859_1);
            for (String needle : needles) {
                assertFalse(constantPool.contains(needle), file + " references " + needle);
            }
        }
    }

    private static List<Path> compiled(String packageName) throws IOException {
        Path root;
        try {
            root = Path.of(WdataApplication.class.getProtectionDomain().getCodeSource().getLocation().toURI());
        } catch (URISyntaxException ex) {
            throw new IOException("main classes location is not a URI", ex);
        }
        try (Stream<Path> files = Files.walk(root.resolve(packageName))) {
            return files.filter(file -> file.getFileName().toString().endsWith(".class")).sorted().toList();
        }
    }
}
