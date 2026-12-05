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
import static org.mockito.Mockito.mock;
import static org.springframework.web.socket.WebSocketHttpHeaders.SEC_WEBSOCKET_PROTOCOL;

import org.junit.jupiter.api.Test;
import org.springframework.web.socket.SubProtocolCapable;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.server.support.DefaultHandshakeHandler;
import top.continew.starter.messaging.websocket.autoconfigure.WebSocketProperties;
import top.continew.starter.messaging.websocket.core.DefaultWebSocketHandler;
import top.continew.starter.messaging.websocket.dao.WebSocketSessionDao;

import java.util.List;

/**
 * 消息处理器子协议协商测试。
 *
 * <p>用 Spring 自己的协商逻辑证明：处理器只声明 {@code continew.auth.v1}，客户端同时提供的
 * {@code Bearer.} 凭证项不会被选为响应协议。</p>
 *
 * @author wuxi
 * @since 5.0.0
 */
class WdataWebSocketHandlerTest {

    private static final String BEARER_ITEM = "Bearer.dW5pdC10ZXN0LWFjY2Vzcy10b2tlbg";

    private final WdataWebSocketHandler handler =
        new WdataWebSocketHandler(new WebSocketProperties(), mock(WebSocketSessionDao.class));

    @Test
    void shouldAlwaysDeclareOnlyTheFixedAuthProtocol() {
        assertThat(handler).isInstanceOf(SubProtocolCapable.class);
        assertThat(handler).isInstanceOf(DefaultWebSocketHandler.class);
        assertThat(WdataWebSocketHandler.AUTH_SUBPROTOCOL).isEqualTo("continew.auth.v1");
        assertThat(handler.getSubProtocols()).containsExactly("continew.auth.v1");
        assertThat(handler.getSubProtocols()).isSameAs(handler.getSubProtocols());
        assertThatThrownBy(() -> handler.getSubProtocols().add("chat.v2"))
            .isInstanceOf(UnsupportedOperationException.class);
    }

    @Test
    void shouldLetSpringNegotiateOnlyTheFixedProtocol() {
        ExposedHandshakeHandler handshakeHandler = new ExposedHandshakeHandler();

        assertThat(handshakeHandler.supportedProtocols(handler))
            .containsExactly("continew.auth.v1");

        // 浏览器把固定协议名与凭证项写在同一行
        WebSocketHttpHeaders browserOffer = new WebSocketHttpHeaders();
        browserOffer.set(SEC_WEBSOCKET_PROTOCOL, "continew.auth.v1, " + BEARER_ITEM);
        assertThat(handshakeHandler.negotiate(browserOffer.getSecWebSocketProtocol(), handler))
            .isEqualTo("continew.auth.v1");

        // 只有凭证项时没有可协商的协议，凭证项不会成为响应协议
        assertThat(handshakeHandler.negotiate(List.of(BEARER_ITEM), handler)).isNull();
        assertThat(handshakeHandler.negotiate(List.of("Bearer.continew.auth.v1"), handler))
            .isNull();
    }

    /**
     * 暴露 Spring 握手处理器受保护方法的探针。
     */
    private static final class ExposedHandshakeHandler extends DefaultHandshakeHandler {

        List<String> supportedProtocols(WebSocketHandler target) {
            return determineHandlerSupportedProtocols(target);
        }

        String negotiate(List<String> requestedProtocols, WebSocketHandler target) {
            return selectProtocol(requestedProtocols, target);
        }
    }
}
