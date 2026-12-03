package tech.wdata;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class WdataApplication {
    public static void main(String[] args) {
        SpringApplication.run(WdataApplication.class, args);
    }
}
