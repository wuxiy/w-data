# DS 项目关联联调

本目录用于隔离验证，不是生产部署。2026-12-03 的测试使用单独的 DolphinScheduler 3.4.3 standalone、PostgreSQL 和 w-data 测试 schema；没有连接业务源，也没有直接写 DS 内部表。[脱敏结果](evidence-2026-12-03.json)记录了真实 API、响应丢失和进程重启的范围。

`compose.yaml` 不发布宿主机端口，使用独立 Compose 项目和数据卷。使用前需要在空测试目录准备 `ds/` 发行包及 Java 8，按环境设置 `PG_IMAGE`、`JAVA_IMAGE`、`POC_PG_PASSWORD`，并将环境文件限制为当前用户可读。`init` 会运行 DS 官方初始化工具，只能指向新建的空数据库；`docker compose --profile init run --rm init` 成功后再启动 `ds`。新实例使用官方初始测试账号；令牌须通过 DS API 生成，放在本机受限临时文件，不写入仓库。

本轮使用测试服务器上的独立临时目录，Compose 项目为 `wdata_ds_link_p1`。容器通过内部网络通信；测试程序用 SSH 转发连接 DS 和另一个独立的 w-data PostgreSQL schema。测试后的卷和该目录保留供复核。端口映射、镜像 ID、JDK 路径和凭据应按实际环境配置，不能将此实验配置直接用于生产。

后端真实接口回归需要事先完成业务库迁移，并设置 `WDATA_TEST_DB_URL`、`WDATA_TEST_DB_USER`、`WDATA_TEST_DB_PASSWORD`、`WDATA_TEST_DS_BASE_URL`、`WDATA_TEST_DS_TOKEN` 后运行 `SchedulerProjectDolphinTest`。测试会在专用 DS 中创建合成项目；它们只属于实验实例。

`drop-response-proxy.py` 将请求转发至指定的本机 DS 隧道，在上游创建成功后丢弃客户端响应，只记录创建次数和上游成功次数；不会记录令牌。进程重启实验先通过该代理启动 w-data，确认关联状态为 `UNKNOWN` 后停止进程，再直接连接同一 DS 重启；确认状态变为 `LINKED`、DS 中精确匹配一项且编号一致。此测试不等同于实际网络分区或长期高并发验证。

`concurrent-create.py` 在明确设置 `WDATA_DS_EXPERIMENT_ACK=disposable` 且 DS 地址为本机回环隧道时，向测试实例发送 8 个同名创建请求，随后查询并核对精确名称及标记。它会留下一个合成 DS 项目，因此只可用于专用实验环境。
