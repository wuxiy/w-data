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
import static org.mockito.Mockito.mock;

import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;
import top.continew.starter.auth.refresh.token.api.AccessSessionValidator;
import top.continew.starter.auth.refresh.token.autoconfigure.RefreshTokenProperties;
import top.continew.starter.auth.refresh.token.support.RefreshTokenCodec;
import top.continew.starter.auth.refresh.token.websocket.WebSocketCredentialRegistry;
import top.continew.starter.messaging.websocket.autoconfigure.WebSocketAutoConfiguration;
import top.continew.starter.messaging.websocket.autoconfigure.WebSocketProperties;
import top.continew.starter.messaging.websocket.core.DefaultWebSocketHandler;
import top.continew.starter.messaging.websocket.core.WebSocketClientService;
import top.continew.starter.messaging.websocket.dao.WebSocketSessionDao;

/**
 * 覆盖层握手 Bean 与库自动配置的装配断言。
 *
 * <p>以 {@link AutoConfigurations} 注册库的 {@link WebSocketAutoConfiguration}，保持“用户配置先于
 * 自动配置”的顺序。握手服务的依赖用替身 Bean 提供，会话 DAO 由自动配置提供；不加载
 * {@code AuthRefreshAutoConfiguration}，握手服务默认 Bean 的让位由真实握手探针证明。</p>
 *
 * @author wuxi
 * @since 5.0.0
 */
class WdataWebSocketConfigurationTest {

    private static final String MESSAGING_ENABLED = "continew-starter.messaging.websocket.enabled";
    private static final String TEST_SECRET = "unit-test-only-refresh-secret-not-a-real-credential";

    private final ApplicationContextRunner messagingRunner = new ApplicationContextRunner()
        .withConfiguration(AutoConfigurations.of(WebSocketAutoConfiguration.class))
        .withBean(AccessSessionValidator.class, () -> mock(AccessSessionValidator.class))
        .withBean(RefreshTokenCodec.class, WdataWebSocketConfigurationTest::refreshTokenCodec)
        .withBean(WebSocketCredentialRegistry.class, WebSocketCredentialRegistry::new);

    @Test
    void shouldReplaceBothLibraryDefaultsWithOverlayBeans() {
        messagingRunner.withUserConfiguration(WdataWebSocketConfiguration.class).run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context).hasSingleBean(WebSocketClientService.class);
            assertThat(context).hasSingleBean(DefaultWebSocketHandler.class);
            assertThat(context).hasSingleBean(WdataWebSocketClientService.class);
            assertThat(context).hasSingleBean(WdataWebSocketHandler.class);
            assertThat(context.getBean(WebSocketClientService.class))
                .isExactlyInstanceOf(WdataWebSocketClientService.class);
            assertThat(context.getBean(DefaultWebSocketHandler.class))
                .isExactlyInstanceOf(WdataWebSocketHandler.class);
            // 端点注册只按 WebSocketHandler 注入一次：默认处理器必须已让位
            assertThat(context).hasSingleBean(WebSocketHandler.class);
            assertThat(context).hasSingleBean(HandshakeInterceptor.class);
            assertThat(context).hasSingleBean(WebSocketSessionDao.class);
        });
    }

    @Test
    void shouldKeepTheLibraryDefaultHandlerWhenTheOverlayIsAbsent() {
        messagingRunner
            .withBean(WebSocketClientService.class, () -> mock(WebSocketClientService.class))
            .run(context -> {
                assertThat(context).hasNotFailed();
                assertThat(context).hasSingleBean(DefaultWebSocketHandler.class);
                assertThat(context.getBean(DefaultWebSocketHandler.class))
                    .isExactlyInstanceOf(DefaultWebSocketHandler.class);
            });
    }

    @Test
    void shouldSkipTheOverlayBeansWhenTheEndpointIsDisabled() {
        messagingRunner.withUserConfiguration(WdataWebSocketConfiguration.class)
            .withPropertyValues(MESSAGING_ENABLED + "=false")
            .run(context -> {
                assertThat(context).hasNotFailed();
                assertThat(context).doesNotHaveBean(WebSocketClientService.class);
                assertThat(context).doesNotHaveBean(DefaultWebSocketHandler.class);
                assertThat(context).doesNotHaveBean(WebSocketHandler.class);
            });
    }

    @Test
    void shouldFailToStartWhenTheHandlerIsDeclaredAsTheInterface() {
        messagingRunner.withUserConfiguration(InterfaceTypedHandlerConfiguration.class)
            .run(context -> {
                assertThat(context).hasFailed();
                assertThat(context.getStartupFailure()).hasMessageContaining("WebSocketHandler");
            });
    }

    /**
     * 把处理器 Bean 声明成接口的错误写法：库的默认处理器不会让位，端点注册出现歧义。
     */
    @Configuration(proxyBeanMethods = false)
    static class InterfaceTypedHandlerConfiguration {

        @Bean
        WebSocketHandler interfaceTypedHandler(WebSocketSessionDao webSocketSessionDao) {
            return new WdataWebSocketHandler(new WebSocketProperties(), webSocketSessionDao);
        }
    }

    /**
     * 只用于装配的测试编解码器。
     *
     * @return 测试编解码器
     */
    private static RefreshTokenCodec refreshTokenCodec() {
        RefreshTokenProperties properties = new RefreshTokenProperties();
        properties.setSecret(TEST_SECRET);
        return new RefreshTokenCodec(properties);
    }
}
