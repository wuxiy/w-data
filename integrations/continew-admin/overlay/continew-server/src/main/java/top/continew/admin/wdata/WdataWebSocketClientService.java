/*
 * Copyright (c) 2022-present Charles7c Authors. All Rights Reserved.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package top.continew.admin.wdata;

import static org.springframework.web.socket.WebSocketHttpHeaders.SEC_WEBSOCKET_PROTOCOL;

import org.springframework.http.server.ServletServerHttpRequest;
import top.continew.starter.auth.refresh.token.api.AccessSessionValidator;
import top.continew.starter.auth.refresh.token.support.AccessTokenClaimsReader;
import top.continew.starter.auth.refresh.token.support.RefreshTokenCodec;
import top.continew.starter.auth.refresh.token.websocket.WebSocketCredentialRegistry;
import top.continew.starter.core.exception.BusinessException;
import top.continew.starter.messaging.websocket.core.WebSocketClientService;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;

/**
 * Authenticates the message WebSocket handshake from the {@code Sec-WebSocket-Protocol} header only.
 *
 * <p>The wire contract is the one designed in ContiNew Starter commit {@code e3e04c4c} (LGPL-3.0):
 * the client offers {@code Bearer.<base64url(accessToken)>} as a sub-protocol item, the token being
 * UTF-8 encoded and base64url encoded without padding. This class is an independent implementation of
 * that design and does not contain upstream source code. The first item in request order that decodes
 * as base64url is the credential; when it fails validation the handshake is rejected instead of
 * trying a later item. Request parameters are never read, so the {@code ?token=} channel stays closed.</p>
 *
 * <p>Validation, fingerprinting and credential registration follow the library's
 * {@code WebSocketClientServiceImpl}: the handshake passes only when the login subject resolves and the
 * authentication session is still valid; the client ID is the token fingerprint (safe for logs and DAO
 * keys), and the raw token is registered in the {@link WebSocketCredentialRegistry} that the
 * revocation broadcast and the periodic check depend on. The raw token is never logged.</p>
 *
 * @author wuxi
 * @since 5.0.0
 */
public class WdataWebSocketClientService implements WebSocketClientService {

    private static final String BEARER_PROTOCOL_PREFIX = "Bearer.";
    private static final String EXPIRED_MESSAGE = "登录已过期，请重新登录";

    private final AccessSessionValidator accessSessionValidator;
    private final RefreshTokenCodec tokenCodec;
    private final WebSocketCredentialRegistry credentialRegistry;

    public WdataWebSocketClientService(AccessSessionValidator accessSessionValidator,
        RefreshTokenCodec tokenCodec, WebSocketCredentialRegistry credentialRegistry) {
        this.accessSessionValidator = accessSessionValidator;
        this.tokenCodec = tokenCodec;
        this.credentialRegistry = credentialRegistry;
    }

    @Override
    public String getClientId(ServletServerHttpRequest request) {
        List<String> protocolHeaders = request.getHeaders().getOrEmpty(SEC_WEBSOCKET_PROTOCOL);
        String token = resolveBearerToken(protocolHeaders);
        if (token == null || token.isBlank()
            || AccessTokenClaimsReader.resolveLoginIdQuietly(token) == null
            || accessSessionValidator.isInvalid(token)) {
            throw new BusinessException(EXPIRED_MESSAGE);
        }
        String clientId = tokenCodec.fingerprint(token);
        credentialRegistry.register(clientId, token);
        return clientId;
    }

    /**
     * Reads the access token from the offered sub-protocols.
     *
     * <p>Each header line is one list element and may itself hold comma-separated items; items are
     * visited in request order. An item qualifies when it starts with the exact {@code Bearer.} prefix,
     * carries a non-empty remainder and that remainder decodes as base64url. Everything else, including
     * items that cannot be decoded, is ignored.</p>
     *
     * @param protocolHeaders every {@code Sec-WebSocket-Protocol} header line of the handshake request
     * @return the decoded access token, or {@code null} when no item qualifies
     */
    private static String resolveBearerToken(List<String> protocolHeaders) {
        for (String headerLine : protocolHeaders) {
            for (String protocol : headerLine.split(",")) {
                String item = protocol.strip();
                if (!item.startsWith(BEARER_PROTOCOL_PREFIX)
                    || item.length() == BEARER_PROTOCOL_PREFIX.length()) {
                    continue;
                }
                try {
                    return new String(
                        Base64.getUrlDecoder()
                            .decode(item.substring(BEARER_PROTOCOL_PREFIX.length())),
                        StandardCharsets.UTF_8);
                } catch (IllegalArgumentException ignored) {
                    // Not base64url, so not a credential candidate: keep looking at the next item.
                }
            }
        }
        return null;
    }
}
