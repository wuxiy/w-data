# DS / Zeta 可观测性实验

本目录是一次性验证用的实验资产，不是 w-data 生产服务。完整范围、计划和结果见 [验证记录](../../docs/analysis/2026-12-02-1000-ds-zeta-observability-validation.md)。

`compose.yaml` 只创建独立网络、容器和卷，不发布主机端口，不连接已有业务数据库。目标服务器上的官方二进制包置于独立目录的 `dist/`；测试凭据由执行者在该目录 `secrets/` 和独立的 Compose 环境文件中生成，不进入仓库。

实验登记服务只验证 PostgreSQL 持久登记、重复许可和丢失响应等行为；测试用共享令牌和 DS 关闭 sudo 的配置不证明正式环境中的 Worker 身份隔离。FakeSource → Console 不验证真实 Doris 写入或 CDC 一致性。

测试 DS 容器有 2 CPU 限额。在该 CentOS 7 / JDK 8 环境中 DS 报告系统和 JVM CPU 使用率接近 1，而容器实际 CPU 使用率较低；因此测试将 DS 的系统与 JVM CPU 负载保护阈值设为 1.0，其余保护与 Docker 资源限额保留。此项只用于实验，不作为生产建议。

单机验证所用 PostgreSQL、Java 镜像和 JDK 由运行环境提供，必须在结果中记录实际版本与镜像 ID；不能从 `latest` 标签推断版本。删除资源时只对本次 Compose 项目执行操作，不使用全局 prune。

2026-12-02 的隔离环境保存在测试服务器的独立临时目录，不对外发布端口。`secrets/`、DS 元数据库和 Zeta 状态卷只用于此次实验；目录权限为 `700`、环境文件为 `600`。该环境不是可直接用于其他机器的一键安装包。

探针在建立本地 SSH 隧道（DS `127.0.0.1:19123`、Zeta `127.0.0.1:19080`）后使用测试密码环境变量操作；`setup` 创建隔离项目，`start` 手动运行，`schedule` / `unschedule` 开关 30 秒测试计划，`status` 读取实例、日志计数和 Zeta 状态。`--job-profile slow` 只产生 16 条低速合成数据。不同故障点需要按验证记录单独注入并核对；脚本不代表正式权限或单写保证。脱敏的结果快照见 [evidence-2026-12-02.json](evidence-2026-12-02.json)。

2026-12-02 的两份 DS 项目 API 临时快照分别是 [wdata-ds-project-poc-evidence.json](wdata-ds-project-poc-evidence.json) 与 [wdata-ds-project-poc-timeout-evidence.json](wdata-ds-project-poc-timeout-evidence.json)；原执行脚本未保留，不能仅凭快照复现或认定验收通过。2026-12-03 使用独立实例重新验证了创建、并发及响应丢失后的进程重启对账，见[项目关联联调](../ds-project-link/README.md)。

仅针对仍保留本次数据的服务器，可在服务器上重新启动这一个 Compose 项目：

```sh
: "${WDATA_EXPERIMENT_DIR:?请指定测试服务器上的实验目录}"
cd "$WDATA_EXPERIMENT_DIR"
docker compose --env-file secrets/compose.env -p wdata_observe_ifpyg -f compose.yaml up -d
```

等测试容器启动后，在本机检查隧道端口空闲并查询两个测试容器的当前 IP，再启动隧道：

```sh
: "${WDATA_EXPERIMENT_SSH_HOST:?请指定测试服务器 SSH 地址}"
task_ds_ip=$(ssh "$WDATA_EXPERIMENT_SSH_HOST" "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' wdata_observe_ifpyg-ds-1")
task_zeta_ip=$(ssh "$WDATA_EXPERIMENT_SSH_HOST" "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' wdata_observe_ifpyg-zeta-1")
ssh -N -L "127.0.0.1:19123:${task_ds_ip}:12345" -L "127.0.0.1:19080:${task_zeta_ip}:8080" "$WDATA_EXPERIMENT_SSH_HOST"
```

在另一终端进入仓库根目录，设置隔离 DS 的测试管理员密码环境变量 `POC_DS_PASSWORD`，再执行：

```sh
task_state="${TMPDIR:-/tmp}/wdata-replay.json"
python3 experiments/ds-zeta-observability/probe.py setup --state "$task_state" --delay 0 --job-profile slow
python3 experiments/ds-zeta-observability/probe.py start --state "$task_state"
python3 experiments/ds-zeta-observability/probe.py status --state "$task_state"
```

查看到终态后，关闭隧道，并在服务器同一目录执行 `docker compose --env-file secrets/compose.env -p wdata_observe_ifpyg -f compose.yaml stop`。这些步骤不会删除测试卷；如目录、镜像或测试卷已被清理，则需要重新准备实验环境。
