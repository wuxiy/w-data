package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class DatasourceSecretsTest {
    private static String key(int value) {
        byte[] bytes = new byte[32];
        Arrays.fill(bytes, (byte) value);
        return Base64.getEncoder().encodeToString(bytes);
    }

    @Test
    void encryptsWithRandomNonceAndBindsCiphertextToTenantAndDatasource() {
        DatasourceSecrets secrets = new DatasourceSecrets(key(9));
        String password = "测试 password with % and _";
        byte[] first = secrets.encrypt(10, 20, password);
        byte[] second = secrets.encrypt(10, 20, password);
        assertFalse(Arrays.equals(first, second));
        assertFalse(new String(first, StandardCharsets.ISO_8859_1).contains(password));
        assertEquals(password, secrets.decrypt(10, 20, first));
        assertEquals(password, secrets.decrypt(10, 20, second));
        assertThrows(IllegalArgumentException.class, () -> secrets.decrypt(11, 20, first));
        assertThrows(IllegalArgumentException.class, () -> secrets.decrypt(10, 21, first));
        assertThrows(IllegalArgumentException.class, () -> new DatasourceSecrets(key(8)).decrypt(10, 20, first));
    }

    @Test
    void rejectsTamperingAndMalformedCiphertextWithoutLeakingPlaintext() {
        DatasourceSecrets secrets = new DatasourceSecrets(key(3));
        byte[] encrypted = secrets.encrypt(1, 2, "private-value");
        byte[] original = encrypted.clone();
        encrypted[encrypted.length - 1] ^= 1;
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
            () -> secrets.decrypt(1, 2, encrypted));
        assertFalse(ex.toString().contains("private-value"));
        assertThrows(IllegalArgumentException.class, () -> secrets.decrypt(1, 2, new byte[] {1}));
        byte[] badVersion = original.clone();
        badVersion[0] = 2;
        assertThrows(IllegalArgumentException.class, () -> secrets.decrypt(1, 2, badVersion));
        assertEquals("private-value", secrets.decrypt(1, 2, original));
    }

    @Test
    void missingOrInvalidKeyFailsClosed() {
        DatasourceSecrets disabled = new DatasourceSecrets("");
        assertEquals(503, assertThrows(ResponseStatusException.class, () -> disabled.encrypt(1, 2, "value"))
            .getStatusCode().value());
        assertEquals(503, assertThrows(ResponseStatusException.class, () -> disabled.decrypt(1, 2, new byte[29]))
            .getStatusCode().value());
        assertThrows(IllegalStateException.class, () -> new DatasourceSecrets("not base64"));
        assertThrows(IllegalStateException.class,
            () -> new DatasourceSecrets(Base64.getEncoder().encodeToString(new byte[16])));
        assertThrows(IllegalArgumentException.class, () -> new DatasourceSecrets(key(1)).encrypt(1, 0, "value"));
    }
}
