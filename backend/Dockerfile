FROM maven:3.9-eclipse-temurin-25 AS build
WORKDIR /app
COPY . .

RUN --mount=type=cache,target=/root/.m2 \
    mvn clean package -DskipTests -pl application -am

RUN find /app/application/target -maxdepth 1 -name "*.jar" ! -name "*-plain.jar" -exec cp {} /app/app.jar \; && \
    java -Djarmode=tools -jar /app/app.jar extract --layers --destination /app/extracted

FROM eclipse-temurin:25-jre-alpine
WORKDIR /app

RUN addgroup -S spring && adduser -S spring -G spring

COPY --from=build /app/extracted/dependencies/ ./
COPY --from=build /app/extracted/spring-boot-loader/ ./
COPY --from=build /app/extracted/snapshot-dependencies/ ./
COPY --from=build /app/extracted/application/ ./

USER spring:spring
EXPOSE 8080

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-Djava.security.egd=file:/dev/./urandom", "-jar", "app.jar"]