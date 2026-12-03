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

import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import top.continew.admin.common.constant.CacheConstants;
import top.continew.starter.cache.multicache.util.CacheUtils;

/**
 * Refresh cached role menus after startup migrations.
 *
 * @author wuxi
 * @since 5.0.0
 */
@Component
public class WdataMenuCacheRefresh {

    /**
     * Evict role menu caches so they reflect the migrated menu status.
     */
    @EventListener(ApplicationReadyEvent.class)
    public void refreshRoleMenus() {
        CacheUtils.evictAll(CacheConstants.ROLE_MENU_KEY_PREFIX);
    }
}
