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

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.web.socket.WebSocketHttpHeaders.SEC_WEBSOCKET_PROTOCOL;

import cn.dev33.satoken.stp.StpUtil;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.MockedStatic;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.mock.web.MockHttpServletRequest;
import top.continew.starter.auth.refresh.token.api.AccessSessionValidator;
import top.continew.starter.auth.refresh.token.autoconfigure.RefreshTokenProperties;
import top.continew.starter.auth.refresh.token.support.RefreshTokenCodec;
import top.continew.starter.auth.refresh.token.websocket.WebSocketCredentialRegistry;
import top.continew.starter.core.exception.BusinessException;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

/**
 * 握手凭证读取与校验测试。
 *
 * <p>凭证只经 {@code Sec-WebSocket-Protocol} 子协议传递。登录主体经 {@code mockStatic(StpUtil.class)}
 * 加常量令牌串解析，会话校验器与凭证登记用测试替身；所有令牌串都是测试专用的合成值，不涉及真实凭证。</p>
 *
 * @author wuxi
 * @since 5.0.0
 */
class WdataWebSocketClientServiceTest {

    private static final String TEST_SECRET = "unit-test-only-refresh-secret-not-a-real-credential";
    private static final String ACCESS_TOKEN = "unit-test-access-token";
    private static final String OTHER_TOKEN = "unit-test-other-access-token";
    private static final String EXPIRED_MESSAGE = "登录已过期，请重新登录";

    private final RefreshTokenCodec codec = refreshTokenCodec();
    private final AccessSessionValidator validator = mock(AccessSessionValidator.class);
    private final WebSocketCredentialRegistry registry = spy(new WebSocketCredentialRegistry());
    private final WdataWebSocketClientService service =
        new WdataWebSocketClientService(validator, codec, registry);

    @Test
    void shouldAcceptBearerCredentialFromSubProtocolAndRegisterIt() {
        MockHttpServletRequest servletRequest =
            handshake(null, "continew.auth.v1, " + bearerProtocol(ACCESS_TOKEN));
        try (MockedStatic<StpUtil> stpUtil = mockStatic(StpUtil.class)) {
            stpUtil.when(() -> StpUtil.getLoginIdByToken(ACCESS_TOKEN)).thenReturn(1L);

            String clientId = service.getClientId(new ServletServerHttpRequest(servletRequest));

            assertThat(clientId).isNotEqualTo(ACCESS_TOKEN)
                .isEqualTo(codec.fingerprint(ACCESS_TOKEN));
            assertThat(registry.resolve(clientId)).isEqualTo(ACCESS_TOKEN);
            verify(registry).register(clientId, ACCESS_TOKEN);
            verify(validator).isInvalid(ACCESS_TOKEN);
            assertNeverReadsParameters(servletRequest);
        }
    }

    @Test
    void shouldReadTheCredentialAcrossHeaderLinesAndCommaSeparatedItems() {
        MockHttpServletRequest servletRequest = handshake(null, "chat.v2",
            "continew.auth.v1, Bearer.not-base64!",
            "continew.auth.v1,   " + bearerProtocol(ACCESS_TOKEN),
            bearerProtocol(OTHER_TOKEN));
        try (MockedStatic<StpUtil> stpUtil = mockStatic(StpUtil.class)) {
            stpUtil.when(() -> StpUtil.getLoginIdByToken(ACCESS_TOKEN)).thenReturn(1L);

            String clientId = service.getClientId(new ServletServerHttpRequest(servletRequest));

            assertThat(clientId).isEqualTo(codec.fingerprint(ACCESS_TOKEN));
            // 第一个可解码的项即凭证：后面的项不再参与
            stpUtil.verify(() -> StpUtil.getLoginIdByToken(OTHER_TOKEN), never());
            assertThat(registry.findClientIdByToken(OTHER_TOKEN)).isNull();
            assertNeverReadsParameters(servletRequest);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"chat.v2", "Bearer.", "Bearer.***", "Bearer.A", "bearer.dW5pdC10ZXN0",
        "Bearer.a+b/"})
    void shouldIgnoreItemsThatAreNotADecodableBearerCredential(String item) {
        MockHttpServletRequest servletRequest =
            handshake(null, item + ", " + bearerProtocol(ACCESS_TOKEN));
        try (MockedStatic<StpUtil> stpUtil = mockStatic(StpUtil.class)) {
            stpUtil.when(() -> StpUtil.getLoginIdByToken(ACCESS_TOKEN)).thenReturn(1L);

            String clientId = service.getClientId(new ServletServerHttpRequest(servletRequest));

            assertThat(clientId).isEqualTo(codec.fingerprint(ACCESS_TOKEN));
            assertNeverReadsParameters(servletRequest);
        }
    }

    @Test
    void shouldRejectWhenNoItemIsADecodableBearerCredential() {
        MockHttpServletRequest servletRequest =
            handshake(null, "chat.v2", "Bearer.", "Bearer.***", "Bearer.A");
        try (MockedStatic<StpUtil> stpUtil = mockStatic(StpUtil.class)) {
            assertRejected(servletRequest);

            stpUtil.verifyNoInteractions();
            verify(validator, never()).isInvalid(anyString());
            assertNeverReadsParameters(servletRequest);
        }
    }

    @Test
    void shouldRejectOnTheFirstDecodableCredentialWithoutTryingLaterItems() {
        // ACCESS_TOKEN 可解码但登录主体不可解析；其后的 OTHER_TOKEN 本可通过校验
        MockHttpServletRequest servletRequest =
            handshake(null, bearerProtocol(ACCESS_TOKEN) + ", " + bearerProtocol(OTHER_TOKEN));
        try (MockedStatic<StpUtil> stpUtil = mockStatic(StpUtil.class)) {
            stpUtil.when(() -> StpUtil.getLoginIdByToken(OTHER_TOKEN)).thenReturn(2L);

            assertRejected(servletRequest);

            stpUtil.verify(() -> StpUtil.getLoginIdByToken(OTHER_TOKEN), never());
            assertNeverReadsParameters(servletRequest);
        }
    }

    @Test
    void shouldRejectABlankDecodedCredential() {
        MockHttpServletRequest servletRequest =
            handshake(null, "Bearer." + base64Url("   ") + ", " + bearerProtocol(OTHER_TOKEN));
        try (MockedStatic<StpUtil> stpUtil = mockStatic(StpUtil.class)) {
            stpUtil.when(() -> StpUtil.getLoginIdByToken(OTHER_TOKEN)).thenReturn(2L);

            assertRejected(servletRequest);

            stpUtil.verifyNoInteractions();
        }
    }

    @Test
    void shouldRejectWhenOnlyTheQueryParameterCarriesAValidToken() {
        MockHttpServletRequest servletRequest = handshake(ACCESS_TOKEN);
        try (MockedStatic<StpUtil> stpUtil = mockStatic(StpUtil.class)) {
            stpUtil.when(() -> StpUtil.getLoginIdByToken(ACCESS_TOKEN)).thenReturn(1L);

            assertRejected(servletRequest);

            stpUtil.verifyNoInteractions();
            assertNeverReadsParameters(servletRequest);
        }
    }

    @Test
    void shouldRejectWhenTheQueryTokenIsOfferedAlongsideACredentialFreeSubProtocol() {
        MockHttpServletRequest servletRequest =
            handshake(ACCESS_TOKEN, WdataWebSocketHandler.AUTH_SUBPROTOCOL);
        try (MockedStatic<StpUtil> stpUtil = mockStatic(StpUtil.class)) {
            stpUtil.when(() -> StpUtil.getLoginIdByToken(ACCESS_TOKEN)).thenReturn(1L);

            assertRejected(servletRequest);

            stpUtil.verifyNoInteractions();
            assertNeverReadsParameters(servletRequest);
        }
    }

    @Test
    void shouldRejectWhenTheLoginSubjectDoesNotResolve() {
        MockHttpServletRequest servletRequest = handshake(null, bearerProtocol(ACCESS_TOKEN));
        // StpUtil 已模拟但未打桩：任何令牌都解析不出登录主体
        try (MockedStatic<StpUtil> stpUtil = mockStatic(StpUtil.class)) {
            assertRejected(servletRequest);

            // 登录主体解析失败时不再查询会话
            verify(validator, never()).isInvalid(anyString());
        }
    }

    @Test
    void shouldRejectWhenTheAuthenticationSessionIsInvalid() {
        when(validator.isInvalid(ACCESS_TOKEN)).thenReturn(true);
        MockHttpServletRequest servletRequest = handshake(null, bearerProtocol(ACCESS_TOKEN));
        try (MockedStatic<StpUtil> stpUtil = mockStatic(StpUtil.class)) {
            stpUtil.when(() -> StpUtil.getLoginIdByToken(ACCESS_TOKEN)).thenReturn(1L);

            assertRejected(servletRequest);
        }
    }

    @Test
    void shouldDecodeAUtf8EncodedCredential() {
        String token = "unit-test-访问令牌";
        MockHttpServletRequest servletRequest = handshake(null, bearerProtocol(token));
        try (MockedStatic<StpUtil> stpUtil = mockStatic(StpUtil.class)) {
            stpUtil.when(() -> StpUtil.getLoginIdByToken(token)).thenReturn(1L);

            String clientId = service.getClientId(new ServletServerHttpRequest(servletRequest));

            assertThat(clientId).isEqualTo(codec.fingerprint(token));
            assertThat(registry.resolve(clientId)).isEqualTo(token);
        }
    }

    /**
     * 断言握手被拒：异常与库实现一致，且凭证登记未被调用。
     *
     * @param servletRequest 握手请求
     */
    private void assertRejected(MockHttpServletRequest servletRequest) {
        assertThatThrownBy(() -> service.getClientId(new ServletServerHttpRequest(servletRequest)))
            .isInstanceOf(BusinessException.class)
            .hasMessage(EXPIRED_MESSAGE);
        verify(registry, never()).register(anyString(), anyString());
    }

    /**
     * 断言握手服务没有读取任何请求参数。
     *
     * @param servletRequest 握手请求
     */
    private static void assertNeverReadsParameters(MockHttpServletRequest servletRequest) {
        verify(servletRequest, never()).getParameter(anyString());
        verify(servletRequest, never()).getParameterValues(anyString());
        verify(servletRequest, never()).getParameterMap();
        verify(servletRequest, never()).getParameterNames();
    }

    /**
     * 构造握手请求：可选的 {@code token} 查询参数，以及按行给出的子协议头。
     *
     * @param queryToken 查询参数 {@code token} 的值，为 {@code null} 时不设置
     * @param protocolHeaderLines {@code Sec-WebSocket-Protocol} 头的各行
     * @return 可观察参数读取的握手请求
     */
    private static MockHttpServletRequest handshake(String queryToken,
        String... protocolHeaderLines) {
        MockHttpServletRequest servletRequest = spy(new MockHttpServletRequest());
        if (queryToken != null) {
            servletRequest.setParameter("token", queryToken);
        }
        for (String protocolHeaderLine : protocolHeaderLines) {
            servletRequest.addHeader(SEC_WEBSOCKET_PROTOCOL, protocolHeaderLine);
        }
        return servletRequest;
    }

    /**
     * 把令牌编码为子协议里的 Bearer 项。
     *
     * @param token 明文访问令牌
     * @return {@code Bearer.<base64url>} 形式的子协议项
     */
    private static String bearerProtocol(String token) {
        return "Bearer." + base64Url(token);
    }

    /**
     * base64url 编码（URL 安全字母表、不带填充），与工作台的编码方式一致。
     *
     * @param token 明文访问令牌
     * @return 编码结果
     */
    private static String base64Url(String token) {
        return Base64.getUrlEncoder().withoutPadding()
            .encodeToString(token.getBytes(StandardCharsets.UTF_8));
    }

    /**
     * 只用于计算指纹的测试编解码器。
     *
     * @return 测试编解码器
     */
    private static RefreshTokenCodec refreshTokenCodec() {
        RefreshTokenProperties properties = new RefreshTokenProperties();
        properties.setSecret(TEST_SECRET);
        return new RefreshTokenCodec(properties);
    }
}
