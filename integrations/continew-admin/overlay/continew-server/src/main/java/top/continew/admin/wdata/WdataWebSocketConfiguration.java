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

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import top.continew.starter.auth.refresh.token.api.AccessSessionValidator;
import top.continew.starter.auth.refresh.token.support.RefreshTokenCodec;
import top.continew.starter.auth.refresh.token.websocket.WebSocketCredentialRegistry;
import top.continew.starter.core.constant.PropertiesConstants;
import top.continew.starter.messaging.websocket.autoconfigure.WebSocketProperties;
import top.continew.starter.messaging.websocket.dao.WebSocketSessionDao;

/**
 * Registers the overlay's message WebSocket handshake beans in place of the library defaults.
 *
 * <p>This is application configuration, so it is processed before the library auto-configurations and
 * their {@code @ConditionalOnMissingBean} guards back off: {@code AuthRefreshAutoConfiguration} matches
 * its handshake service by the {@code WebSocketClientService} interface, and
 * {@code WebSocketAutoConfiguration} matches its default handler by the {@code DefaultWebSocketHandler}
 * type returned by its factory method. The handler bean below therefore declares its own class as the
 * return type; declaring the {@code WebSocketHandler} interface instead would keep the library default
 * alive and make the endpoint registration ambiguous at startup. No second {@code WebSocketConfigurer}
 * is added and the library's endpoint registration is untouched. The beans follow the same enabled
 * switch as the messaging WebSocket endpoint.</p>
 *
 * @author wuxi
 * @since 5.0.0
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = PropertiesConstants.MESSAGING_WEBSOCKET,
    name = PropertiesConstants.ENABLED,
    havingValue = "true", matchIfMissing = true)
public class WdataWebSocketConfiguration {

    /**
     * Handshake service that reads the access token from the {@code Sec-WebSocket-Protocol} header.
     *
     * @param accessSessionValidator validator of the authentication session bound to the access token
     * @param tokenCodec codec that derives the client ID fingerprint from the token
     * @param credentialRegistry registry the revocation broadcast and the periodic check read from
     * @return the overlay handshake service
     */
    @Bean
    public WdataWebSocketClientService wdataWebSocketClientService(
        AccessSessionValidator accessSessionValidator, RefreshTokenCodec tokenCodec,
        WebSocketCredentialRegistry credentialRegistry) {
        return new WdataWebSocketClientService(accessSessionValidator, tokenCodec,
            credentialRegistry);
    }

    /**
     * Message handler that negotiates only the fixed authentication sub-protocol.
     *
     * @param webSocketProperties messaging WebSocket properties of the endpoint
     * @param webSocketSessionDao session DAO the handler registers connections with
     * @return the overlay message handler
     */
    @Bean
    public WdataWebSocketHandler wdataWebSocketHandler(WebSocketProperties webSocketProperties,
        WebSocketSessionDao webSocketSessionDao) {
        return new WdataWebSocketHandler(webSocketProperties, webSocketSessionDao);
    }
}
