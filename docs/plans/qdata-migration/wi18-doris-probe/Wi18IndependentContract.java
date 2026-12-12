import java.sql.*; import java.util.*;
public class Wi18IndependentContract {
 static int checks=0, statementStage=0;
 static void check(boolean b,String s) { checks++; System.out.println(s+"="+(b?"PASS":"FAIL")); if(!b) throw new AssertionError(s); }
 static void sql(Statement s,String q)throws SQLException{statementStage++;s.execute(q);}
 static int count(ResultSet r)throws SQLException{try(r){int n=0;while(r.next())n++;return n;}}
 static List<String> columns(ResultSet rs)throws SQLException {List<String> out=new ArrayList<>();try(rs){while(rs.next())out.add(rs.getString("COLUMN_NAME")+":"+rs.getString("TYPE_NAME")+":"+rs.getInt("NULLABLE")+":"+rs.getInt("ORDINAL_POSITION"));}return out;}
 static void diagnostic(String label,SQLException e){String msg=String.valueOf(e.getMessage()).toLowerCase(Locale.ROOT);String kind=msg.contains("access denied")||msg.contains("permission denied")||msg.contains("not authorized")?"permission":msg.contains("syntax error")||msg.contains("parse error")||msg.contains("syntax is")?"syntax":msg.contains("not supported")||msg.contains("unsupported")?"unsupported":msg.contains("invalid")||msg.contains("incorrect")?"invalid": "unclassified"; System.out.println(label+" error class="+kind+" sqlstate="+e.getSQLState()+" code="+e.getErrorCode());
 for(String token:new String[]{"parse","mismatched","unexpected","syntax","primary","not support","unsupported","privilege","permission","not allowed","unknown","invalid","incorrect","analysisexception"})if(msg.contains(token))System.out.println(label+" error indicator="+token);}
 static boolean denied(Statement s,String q){try{s.execute(q);return false;}catch(SQLException e){return true;}}
 static Connection connect(String db,String user,String pass,String mode,boolean info)throws SQLException { Properties p=new Properties();p.setProperty("user",user);p.setProperty("password",pass);p.setProperty("sslMode","DISABLED");p.setProperty("connectTimeout","4000");p.setProperty("socketTimeout","10000");p.setProperty("databaseTerm",mode);p.setProperty("useInformationSchema",Boolean.toString(info));return DriverManager.getConnection("jdbc:mysql://127.0.0.1:"+System.getenv("WI18_PROBE_PORT")+"/"+db,p); }
 public static void main(String[]a) { try { run(); } catch (Throwable e) { System.err.println("probe failed at setup step="+statementStage+": "+e.getClass().getSimpleName()+(e instanceof SQLException ? " SQLState="+((SQLException)e).getSQLState() : "")); System.exit(1); } }
 static void run() throws Exception {
 String pw=UUID.randomUUID().toString().replace("-","");
 try(Connection root=connect("","root","","CATALOG",false); Statement s=root.createStatement()){
  System.out.println("driver="+root.getMetaData().getDriverVersion());
  try(ResultSet r=s.executeQuery("SHOW FRONTENDS")){while(r.next())System.out.println("feVersion="+r.getString("Version"));}
  sql(s,"CREATE DATABASE `wi18-a`");sql(s,"CREATE DATABASE `wi18_b`");
  boolean quoteDb; try {sql(s,"CREATE DATABASE `wi18``quoted`");quoteDb=true;} catch(SQLException e){quoteDb=false;diagnostic("quoted database",e);} System.out.println("quoted database created="+quoteDb);
  String props=" DISTRIBUTED BY HASH(`Id`) BUCKETS 1 PROPERTIES (\"replication_num\"=\"1\")";
  sql(s,"CREATE TABLE `wi18-a`.`same` (`Id` INT NOT NULL, `Second` INT NOT NULL, `value` VARCHAR(30)) UNIQUE KEY(`Id`,`Second`)"+props);
  sql(s,"CREATE TABLE `wi18_b`.`same` (`Id` INT NOT NULL, `other` INT) DUPLICATE KEY(`Id`)"+props);
  boolean quoteTable=false; try {sql(s,"CREATE TABLE `wi18-a`.`has``quote` (`Id` INT, `value` VARCHAR(30)) DUPLICATE KEY(`Id`)"+props);quoteTable=true;} catch(SQLException e) {} System.out.println("quoted table created="+quoteTable);
  sql(s,"CREATE TABLE `wi18-a`.`hidden` (`Id` INT) DUPLICATE KEY(`Id`)"+props);
  sql(s,"CREATE TABLE `wi18-a`.`agg` (`Id` INT, `Second` INT, `val` BIGINT SUM) AGGREGATE KEY(`Id`,`Second`)"+props);
  boolean primaryCreated; try {sql(s,"CREATE TABLE `wi18-a`.`primary_model` (`Id` INT NOT NULL, `Second` INT NOT NULL, `val` VARCHAR(30)) PRIMARY KEY(`Id`,`Second`)"+props);primaryCreated=true;} catch(SQLException e){primaryCreated=false;diagnostic("PRIMARY model",e);} System.out.println("PRIMARY model table created="+primaryCreated);
  sql(s,"CREATE VIEW `wi18-a`.`visible_view` AS SELECT * FROM `wi18-a`.`same`");
  sql(s,"CREATE USER 'wi18reader' IDENTIFIED BY '"+pw+"'");
  sql(s,"GRANT SELECT_PRIV ON `wi18-a`.`same` TO 'wi18reader'");
  sql(s,"GRANT SELECT_PRIV ON `wi18_b`.`same` TO 'wi18reader'");
  if(quoteTable) sql(s,"GRANT SELECT_PRIV ON `wi18-a`.`has``quote` TO 'wi18reader'");
  sql(s,"GRANT SELECT_PRIV ON `wi18-a`.`agg` TO 'wi18reader'");
  if(primaryCreated) sql(s,"GRANT SELECT_PRIV ON `wi18-a`.`primary_model` TO 'wi18reader'");
  sql(s,"GRANT SELECT_PRIV ON `wi18-a`.`visible_view` TO 'wi18reader'");
  for(String mode:new String[]{"CATALOG","SCHEMA"})for(boolean info:new boolean[]{false,true}){
   try(Connection c=connect("","wi18reader",pw,mode,info); Statement r=c.createStatement()){
    DatabaseMetaData m=c.getMetaData();
    if(mode.equals("CATALOG") && !info) {
      System.out.println("session sql_mode rows="+count(r.executeQuery("SHOW VARIABLES LIKE 'sql_mode'")));
      boolean compat; try {r.execute("SET SESSION show_compatibility_56 = ON");compat=true;}catch(SQLException e){compat=false;}
      System.out.println("session show_compatibility_56 set="+compat);
      if(compat) System.out.println("compatibility mode UNIQUE JDBC key count="+count(m.getPrimaryKeys("wi18-a",null,"same")));
    }
    String cat=mode.equals("CATALOG")?"wi18-a":null;String schema=mode.equals("SCHEMA")?"wi18-a":null;
    check(count(m.getTables(cat,schema,"same",new String[]{"TABLE"}))==1,mode+" info="+info+" allowed table");
    check(count(m.getColumns(cat,schema,"same","%"))==3,mode+" info="+info+" columns");
    List<String> observed=columns(m.getColumns(cat,schema,"same","%"));
    System.out.println(mode+" info="+info+" column attributes="+observed);
    check(observed.size()==3 && observed.get(0).startsWith("Id:") && observed.get(0).endsWith(":0:1") && observed.get(1).startsWith("Second:") && observed.get(1).endsWith(":0:2") && observed.get(2).startsWith("value:") && observed.get(2).endsWith(":1:3"),mode+" info="+info+" column names nullability ordinal");
    int wrong=count(m.getTables(cat,"missing_wi18_schema","same",new String[]{"TABLE"}));
    check(wrong==(mode.equals("CATALOG")?1:0),mode+" info="+info+" wrong schema behavior");
    String cat2=mode.equals("CATALOG")?"wi18_b":null; String schema2=mode.equals("SCHEMA")?"wi18_b":null;
    check(count(m.getColumns(cat2,schema2,"same","%"))==2,mode+" info="+info+" cross database same-name");
    String cat3=mode.equals("CATALOG")?"wi18-a":null; String schema3=mode.equals("SCHEMA")?"wi18-a":null;
    if(quoteTable) check(count(m.getColumns(cat3,schema3,"has`quote","%"))==2,mode+" info="+info+" quoted identifier");
    check(count(r.executeQuery("SELECT * FROM `wi18-a`.`same`"))==0,mode+" info="+info+" empty table");
    check(count(r.executeQuery("SELECT * FROM `wi18-a`.`visible_view`"))==0,mode+" info="+info+" view select");
    check(count(m.getTables(cat,schema,"hidden",null))==0,mode+" info="+info+" hidden");
    check(count(m.getPrimaryKeys(cat,schema,"same"))==0,mode+" info="+info+" unique JDBC keys empty");
    check(count(m.getPrimaryKeys(cat,schema,"agg"))==0,mode+" info="+info+" aggregate JDBC keys empty");
    check(count(m.getPrimaryKeys(cat2,schema2,"same"))==0,mode+" info="+info+" duplicate JDBC keys empty");
    check(!denied(r,"SHOW CREATE TABLE `wi18-a`.`agg`"),mode+" info="+info+" aggregate show create");
    check(!denied(r,"SHOW CREATE TABLE `wi18_b`.`same`"),mode+" info="+info+" duplicate show create");
    if(primaryCreated) {System.out.println(mode+" info="+info+" PRIMARY JDBC key count="+count(m.getPrimaryKeys(cat,schema,"primary_model")));check(!denied(r,"SHOW CREATE TABLE `wi18-a`.`primary_model`"),mode+" info="+info+" primary show create");}
    check(count(m.getTables(cat,schema,"visible_view",null))==1,mode+" info="+info+" view metadata");
    check(!denied(r,"SHOW CREATE TABLE `wi18-a`.`same`"),mode+" info="+info+" show create allowed");
    check(denied(r,"SHOW CREATE TABLE `wi18-a`.`hidden`"),mode+" info="+info+" show create hidden denied");
    check(denied(r,"SELECT * FROM `wi18-a`.`hidden`"),mode+" denied select");
    check(denied(r,"INSERT INTO `wi18-a`.`same` VALUES (1,2,'synthetic')"),mode+" denied insert");
   }
  }
  try {Properties tls=new Properties();tls.setProperty("user","wi18reader");tls.setProperty("password",pw);tls.setProperty("sslMode","REQUIRED");tls.setProperty("connectTimeout","5000");try(Connection t=DriverManager.getConnection("jdbc:mysql://127.0.0.1:"+System.getenv("WI18_PROBE_PORT")+"/",tls)){System.out.println("TLS required connection=success");}}catch(SQLException e){System.out.println("TLS required connection=failed SQLState="+e.getSQLState());}
  try (java.net.ServerSocket free=new java.net.ServerSocket(0,1,java.net.InetAddress.getByName("127.0.0.1"))) {
   int port=free.getLocalPort(); free.close(); Properties p=new Properties();p.setProperty("connectTimeout","2000");p.setProperty("user","wi18reader");p.setProperty("password",pw);
   try {DriverManager.getConnection("jdbc:mysql://127.0.0.1:"+port+"/",p).close();check(false,"unreachable endpoint");} catch(SQLException e){check(true,"unreachable endpoint");}
  }
  try {connect("missing_wi18_database","wi18reader",pw,"CATALOG",false).close();check(false,"nonexistent database");}catch(SQLException e){check(true,"nonexistent database");}
  try {connect("","wi18reader",pw+"x","CATALOG",false).close();check(false,"bad password");}catch(SQLException e){check(true,"bad password");}
  System.out.println("checks="+checks);
 }
 }
}
