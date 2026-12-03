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

import cn.dev33.satoken.annotation.SaCheckLogin;
import cn.dev33.satoken.stp.StpUtil;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import top.continew.admin.common.context.UserContext;
import top.continew.admin.common.context.UserContextHolder;
import top.continew.admin.common.enums.DisEnableStatusEnum;
import top.continew.admin.system.model.query.UserQuery;
import top.continew.admin.system.model.resp.user.UserDetailResp;
import top.continew.admin.system.model.resp.user.UserResp;
import top.continew.admin.system.service.UserService;
import top.continew.starter.extension.crud.model.query.PageQuery;
import top.continew.starter.extension.tenant.context.TenantContextHolder;

import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * Identity boundary for the independent w-data service.
 *
 * @author wuxi
 * @since 5.0.0
 */
@RestController
@RequestMapping("/wdata-identity")
@SaCheckLogin
public class WdataIdentityController {

    private final UserService userService;

    public WdataIdentityController(UserService userService) {
        this.userService = userService;
    }

    /**
     * Return the verified session identity and permissions.
     *
     * @return current identity
     */
    @GetMapping("/me")
    public Identity me() {
        UserContext context = verifiedContext();
        return new Identity(context.getId().toString(), context.getTenantId().toString(),
            context.getUsername(), context.isSuperAdmin(),
            context.getPermissions() == null ? Set.of() : Set.copyOf(context.getPermissions()));
    }

    /**
     * Search active users in the current tenant.
     *
     * @param keyword name or username filter
     * @param page page number
     * @return matching users
     */
    @GetMapping("/users")
    public UserPage users(@RequestParam(value = "keyword", defaultValue = "") String keyword,
        @RequestParam(value = "page", defaultValue = "1") int page) {
        requireDirectoryPermission(verifiedContext());
        if (keyword.length() > 128 || page < 1 || page > 10000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        UserQuery query = new UserQuery();
        query.setDescription(keyword);
        query.setStatus(DisEnableStatusEnum.ENABLE);
        var result = userService.page(query, new PageQuery(page, 20));
        return new UserPage(result.getList().stream().map(WdataIdentityController::person).toList(),
            result.getTotal());
    }

    /**
     * Validate an active user in the current tenant.
     *
     * @param id user identifier
     * @return user information
     */
    @GetMapping("/users/{id}")
    public Person user(@PathVariable("id") Long id) {
        requireDirectoryPermission(verifiedContext());
        UserDetailResp user = userService.get(id);
        if (user == null || !DisEnableStatusEnum.ENABLE.equals(user.getStatus())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return new Person(user.getId().toString(), user.getUsername(), user.getNickname(),
            maskedPhone(user.getPhone()));
    }

    /**
     * Resolve user names and masked contact details for project lists.
     *
     * @param ids user identifiers
     * @return matching users
     */
    @GetMapping("/users/lookup")
    public List<Person> lookup(@RequestParam("ids") List<Long> ids) {
        requireDirectoryPermission(verifiedContext());
        if (ids.isEmpty() || ids.size() > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        UserQuery query = new UserQuery();
        query.setUserIds(ids);
        return userService.page(query, new PageQuery(1, 100)).getList().stream()
            .map(WdataIdentityController::person).toList();
    }

    private static UserContext verifiedContext() {
        StpUtil.checkLogin();
        UserContext context = UserContextHolder.getContext();
        Long tokenTenant = UserContextHolder.getExtraContext().getTenantId();
        if (!TenantContextHolder.isTenantEnabled() || context == null || tokenTenant == null
            || context.getId() == null || context.getTenantId() == null
            || !Objects.equals(context.getId(), StpUtil.getLoginIdAsLong())
            || !Objects.equals(tokenTenant, context.getTenantId())
            || !Objects.equals(tokenTenant, TenantContextHolder.getTenantId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无法确认当前租户身份");
        }
        return context;
    }

    private static void requireDirectoryPermission(UserContext context) {
        Set<String> permissions = context.getPermissions();
        if (!context.isSuperAdmin() && (permissions == null || permissions.stream()
            .noneMatch(p -> p.equals("*:*:*") || p.equals("att:project:list")
                || p.equals("att:project:add")
                || p.equals("att:project:edit") || p.equals("att:projectUserRel:list")
                || p.equals("att:projectUserRel:add")
                || p.equals("att:project:project:add")))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
    }

    private static Person person(UserResp user) {
        return new Person(user.getId().toString(), user.getUsername(), user.getNickname(),
            maskedPhone(user.getPhone()));
    }

    private static String maskedPhone(String phone) {
        if (phone == null || phone.isBlank()) {
            return null;
        }
        return phone.length() == 11 ? phone.substring(0, 3) + "****" + phone.substring(7) : "****";
    }

    public record Identity(String id, String tenantId, String username, boolean superAdmin,
        Set<String> permissions) {
    }

    public record Person(String id, String username, String nickname, String phone) {
    }

    public record UserPage(List<Person> list, long total) {
    }
}
