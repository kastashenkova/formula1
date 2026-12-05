package org.example.support;

import java.util.concurrent.Executor;
import org.springframework.boot.batch.autoconfigure.BatchTaskExecutor;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.core.task.SyncTaskExecutor;
import org.springframework.scheduling.annotation.AsyncConfigurer;

@TestConfiguration(proxyBeanMethods = false)
public class SyncTaskExecutorConfiguration {

    @Bean
    public AsyncConfigurer syncAsyncConfigurer() {
        return new AsyncConfigurer() {
            @Override
            public Executor getAsyncExecutor() {
                return new SyncTaskExecutor();
            }
        };
    }

    @Bean
    @Primary
    @BatchTaskExecutor
    public SyncTaskExecutor syncBatchTaskExecutor() {
        return new SyncTaskExecutor();
    }
}
