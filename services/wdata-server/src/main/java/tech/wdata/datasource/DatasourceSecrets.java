package tech.wdata.datasource;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** Encrypts connection credentials independently of the business database. */
@Component
public class DatasourceSecrets {
    private static final byte VERSION = 1;
    private static final int NONCE_BYTES = 12;
    private static final int TAG_BYTES = 16;
    private static final int MAX_SECRET_CHARS = 4096;
    private final SecretKeySpec key;
    private final SecureRandom random = new SecureRandom();

    public DatasourceSecrets(@Value("${wdata.datasource.master-key:}") String masterKey) {
        if (masterKey == null || masterKey.isEmpty()) {
            key = null;
            return;
        }
        byte[] decoded;
        try {
            decoded = Base64.getDecoder().decode(masterKey);
        } catch (IllegalArgumentException ex) {
            throw new IllegalStateException("数据源密钥配置无效");
        }
        if (decoded.length != 32) {
            Arrays.fill(decoded, (byte) 0);
            throw new IllegalStateException("数据源密钥配置无效");
        }
        key = new SecretKeySpec(decoded, "AES");
        Arrays.fill(decoded, (byte) 0);
    }

    public byte[] encrypt(long tenantId, long datasourceId, String secret) {
        requireKeyAndIdentity(tenantId, datasourceId);
        if (secret == null || secret.length() > MAX_SECRET_CHARS) {
            throw new IllegalArgumentException("数据源凭据无效");
        }
        byte[] nonce = new byte[NONCE_BYTES];
        random.nextBytes(nonce);
        byte[] plaintext = secret.getBytes(StandardCharsets.UTF_8);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BYTES * 8, nonce));
            cipher.updateAAD(aad(tenantId, datasourceId));
            byte[] encrypted = cipher.doFinal(plaintext);
            return ByteBuffer.allocate(1 + nonce.length + encrypted.length)
                .put(VERSION).put(nonce).put(encrypted).array();
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("数据源凭据加密失败");
        } finally {
            Arrays.fill(plaintext, (byte) 0);
        }
    }

    public String decrypt(long tenantId, long datasourceId, byte[] encrypted) {
        requireKeyAndIdentity(tenantId, datasourceId);
        if (encrypted == null || encrypted.length < 1 + NONCE_BYTES + TAG_BYTES
            || encrypted.length > 1 + NONCE_BYTES + TAG_BYTES + MAX_SECRET_CHARS * 4
            || encrypted[0] != VERSION) {
            throw new IllegalArgumentException("数据源凭据无法解密");
        }
        try {
            byte[] nonce = Arrays.copyOfRange(encrypted, 1, 1 + NONCE_BYTES);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BYTES * 8, nonce));
            cipher.updateAAD(aad(tenantId, datasourceId));
            byte[] plaintext = cipher.doFinal(encrypted, 1 + NONCE_BYTES,
                encrypted.length - 1 - NONCE_BYTES);
            try {
                return new String(plaintext, StandardCharsets.UTF_8);
            } finally {
                Arrays.fill(plaintext, (byte) 0);
            }
        } catch (GeneralSecurityException ex) {
            throw new IllegalArgumentException("数据源凭据无法解密");
        }
    }

    private void requireKeyAndIdentity(long tenantId, long datasourceId) {
        if (key == null) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "数据源凭据服务不可用");
        if (tenantId < 0 || datasourceId <= 0) throw new IllegalArgumentException("数据源标识无效");
    }

    private static byte[] aad(long tenantId, long datasourceId) {
        return ByteBuffer.allocate(1 + Long.BYTES * 2).put(VERSION).putLong(tenantId)
            .putLong(datasourceId).array();
    }
}
