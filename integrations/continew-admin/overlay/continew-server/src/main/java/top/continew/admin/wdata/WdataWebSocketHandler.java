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

import org.springframework.web.socket.SubProtocolCapable;
import top.continew.starter.messaging.websocket.autoconfigure.WebSocketProperties;
import top.continew.starter.messaging.websocket.core.DefaultWebSocketHandler;
import top.continew.starter.messaging.websocket.dao.WebSocketSessionDao;

import java.util.List;

/**
 * Message WebSocket handler that negotiates only the fixed authentication sub-protocol.
 *
 * <p>Under the handshake contract designed in ContiNew Starter commit {@code e3e04c4c} (LGPL-3.0) the
 * client offers two sub-protocol items: {@code continew.auth.v1} for negotiation and a
 * {@code Bearer.<base64url>} item that only carries the access token. Spring selects a negotiated
 * protocol from the names the handler declares, so declaring exactly {@link #AUTH_SUBPROTOCOL} makes the
 * response echo that name and nothing else; the credential item is never negotiated. The token itself
 * is read by {@link WdataWebSocketClientService}, and everything after the handshake behaves exactly as
 * in the library handler.</p>
 *
 * @author wuxi
 * @since 5.0.0
 */
public class WdataWebSocketHandler extends DefaultWebSocketHandler implements SubProtocolCapable {

    /**
     * The only sub-protocol this handler negotiates. It is a fixed name and carries no credential.
     */
    public static final String AUTH_SUBPROTOCOL = "continew.auth.v1";

    private static final List<String> SUB_PROTOCOLS = List.of(AUTH_SUBPROTOCOL);

    public WdataWebSocketHandler(WebSocketProperties webSocketProperties,
        WebSocketSessionDao webSocketSessionDao) {
        super(webSocketProperties, webSocketSessionDao);
    }

    @Override
    public List<String> getSubProtocols() {
        return SUB_PROTOCOLS;
    }
}
