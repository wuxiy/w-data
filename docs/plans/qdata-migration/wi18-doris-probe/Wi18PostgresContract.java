import java.sql.*;import java.util.*;
public class Wi18PostgresContract {
 static int checks=0; static void check(boolean ok,String name){System.out.println(name+"="+(ok?"PASS":"FAIL"));checks++;if(!ok)throw new AssertionError();}
 static int count(ResultSet r)throws Exception{try(r){int n=0;while(r.next())n++;return n;}}
 static String pattern(DatabaseMetaData m,String v)throws Exception{String e=m.getSearchStringEscape();return v.replace(e,e+e).replace("_",e+"_").replace("%",e+"%");}
 public static void main(String[] args){try{run();}catch(Throwable e){System.err.println("probe failed: "+e.getClass().getSimpleName());System.exit(1);}}
 static void run()throws Exception{
  Properties p=new Properties();p.setProperty("user","postgres");p.setProperty("password",System.getenv("WI18_PG_PASSWORD"));p.setProperty("connectTimeout","5");
  try(Connection c=DriverManager.getConnection("jdbc:postgresql://127.0.0.1:"+System.getenv("WI18_PG_PORT")+"/postgres",p);Statement s=c.createStatement()){
   System.out.println("driver="+c.getMetaData().getDriverVersion());try(ResultSet r=s.executeQuery("show server_version")){r.next();System.out.println("server="+r.getString(1));}
   String schema="x-y\"quoted", table="same\"_%";
   s.execute("CREATE SCHEMA \"x-y\"\"quoted\"");
   s.execute("CREATE TABLE public.\"same\"\"_%\" (id INT NOT NULL, second INT NOT NULL, v TEXT, PRIMARY KEY(id,second))");
   s.execute("CREATE TABLE \"x-y\"\"quoted\".\"same\"\"_%\" (id INT NOT NULL, other INT, PRIMARY KEY(id))");
   DatabaseMetaData m=c.getMetaData();check("public".equals(c.getSchema()),"default schema");
   check(count(m.getColumns(null,pattern(m,"public"),pattern(m,table),null))==3,"default schema columns");
   check(count(m.getColumns(null,pattern(m,schema),pattern(m,table),null))==2,"explicit quoted schema columns");
   check(count(m.getColumns(null,pattern(m,"absent"),pattern(m,table),null))==0,"missing schema no columns");
   check(count(m.getTables(null,pattern(m,schema),pattern(m,table),new String[]{"TABLE"}))==1,"quoted table discovery");
   check(count(m.getPrimaryKeys(null,"public",table))==2,"composite keys");
   check(count(m.getPrimaryKeys(null,schema,table))==1,"quoted schema keys");
   check(count(s.executeQuery("SELECT * FROM \"x-y\"\"quoted\".\"same\"\"_%\""))==0,"quoted SQL identifier and empty table");
   System.out.println("checks="+checks);
  }
 }
}
