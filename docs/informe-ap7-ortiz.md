# Informe S09 · AP7: Despliegue de Infraestructura K8s en AWS (Andes Market)

---

## Portada

- **Curso:** Kubernetes y DevOps
- **Actividad:** S09 · AP7 — Práctica Calificada: Despliegue de Infraestructura K8s en AWS
- **Estudiante:** Carolina Daria Ortiz Castillo
- **Región AWS:** `us-east-1`
- **Video demostrativo (5–8 min):** [https://youtu.be/48F3bIH8_zs
](https://youtu.be/48F3bIH8_zs?si=9WZLd4bsKK7x-Mjr)
---

## 1. Arquitectura de la Solución

La infraestructura de **Andes Market** se desplegó 100 % con Terraform sobre una VPC dedicada (`10.0.0.0/16`) distribuida en dos zonas de disponibilidad (`us-east-1a` y `us-east-1b`). Solo el **Application Load Balancer (ALB)** y un único **NAT Gateway** residen en subredes públicas; los nodos worker de Amazon EKS (`c7i-flex.large`), los pods de la aplicación de 3 capas (`frontend`, `api`, `db`) y el almacenamiento EBS `gp3` viven aislados en subredes privadas.


```mermaid
flowchart TB
    User["Usuarios (Internet)"] --> ALB["ALB Publico (Ingress)<br/>/ -> frontend | /api -> api"]
    subgraph VPC["VPC 10.0.0.0/16 (2 AZs: us-east-1a, us-east-1b)"]
        subgraph Pub["Subredes Publicas (elb=1)"]
            ALB
            NAT["NAT Gateway (1x)"]
        end
        subgraph Priv["Subredes Privadas (internal-elb=1) · Nodos EKS (c7i-flex.large)"]
            subgraph NS["Namespace: andes-prod"]
                FE["frontend (Nginx)<br/>2 replicas"]
                API["api (Node.js)<br/>HPA 2..6 pods"]
                DB["db (PostgreSQL)<br/>StatefulSet + EBS gp3 5Gi"]
                FE --> API
                API --> DB
            end
            Addons["Complementos: metrics-server, AWS LB Controller, EBS CSI Driver"]
        end
        ALB --> FE
        ALB --> API
        Priv -->|Salida a Internet| NAT
    end
    GHA["GitHub Actions"] -->|Push imagen| ECR["Amazon ECR"]
    ECR -->|Pull imagen| Priv
    Priv -->|Logs| CW["Amazon CloudWatch"]
```

---

## 2. Evidencias de las 9 Fases

### Fase 1 · Red base con IaC (Terraform)
Se aprovisionó la VPC `10.0.0.0/16` en 2 zonas de disponibilidad con 2 subredes públicas (`kubernetes.io/role/elb=1`), 2 subredes privadas (`kubernetes.io/role/internal-elb=1`), un Internet Gateway y un único NAT Gateway para optimizar costos.

<img width="927" height="598" alt="Captura de pantalla 2026-12-03 183928" src="https://github.com/user-attachments/assets/963cae27-fc49-42af-ab27-b6952d736769" />

<img width="1472" height="637" alt="Captura de pantalla 2026-12-03 184701" src="https://github.com/user-attachments/assets/e4a7ca92-8050-4992-8d60-c216dbf40351" />

<img width="1915" height="867" alt="Captura de pantalla 2026-12-03 193312" src="https://github.com/user-attachments/assets/cb445d9d-8391-4ac1-8f83-e8474416cbb0" />

---

### Fase 2 · Clúster Amazon EKS
Se creó el clúster `andes-eks-ortiz` (Kubernetes `1.31`) con un Managed Node Group de 2 nodos `c7i-flex.large` (mínimo 1, máximo 3) desplegados en las subredes privadas.

<img width="1463" height="200" alt="Captura de pantalla 2026-12-03 184823" src="https://github.com/user-attachments/assets/7836c4a5-d31b-4845-9030-38a2df437440" />

---

### Fase 3 · Complementos del clúster
Se instalaron `metrics-server` y `aws-load-balancer-controller` con Helm, junto con el addon `aws-ebs-csi-driver` y el `StorageClass` `gp3`.

<img width="808" height="672" alt="Captura de pantalla 2026-12-03 185226" src="https://github.com/user-attachments/assets/f60230bd-d181-4fcc-8098-3bf859b17d46" />

---

### Fase 4 · Imágenes en Amazon ECR
Se construyeron los `Dockerfile` multi-stage con usuario no-root para `frontend` y `api`, y se publicaron en los 2 repositorios de Amazon ECR con escaneo de vulnerabilidades habilitado (`scan_on_push = true`) y etiqueta `v1.0.0`.

<img width="1917" height="481" alt="Captura de pantalla 2026-12-03 193343" src="https://github.com/user-attachments/assets/28450b1a-b044-4e79-9ed7-2171dd4f021f" />

<img width="1917" height="837" alt="Captura de pantalla 2026-12-03 193352" src="https://github.com/user-attachments/assets/909ea354-0471-45cf-83d7-0f9b5768deb7" />

<img width="1917" height="758" alt="Captura de pantalla 2026-12-03 193403" src="https://github.com/user-attachments/assets/bdf056d3-af87-4260-88f0-8e5cef9ccb29" />

---

### Fase 5 · Despliegue de la aplicación (3 capas)
Se desplegó todo en el namespace `andes-prod`: PostgreSQL (`StatefulSet` con PVC `5Gi` en `gp3`, `Service` headless y `Secret`), API REST en Node.js (`Deployment` de 2 réplicas, `ConfigMap`, `Secret`, probes y límites) y Frontend Nginx (`Deployment` de 2 réplicas).

<img width="773" height="365" alt="Captura de pantalla 2026-12-03 212934" src="https://github.com/user-attachments/assets/d64ec339-93a8-41a9-9814-a54c1a0cf07b" />

<img width="1166" height="435" alt="Captura de pantalla 2026-12-03 213028" src="https://github.com/user-attachments/assets/7b3f362f-aff3-438a-8852-ba88a7272806" />

<img width="1782" height="953" alt="Captura de pantalla 2026-12-03 191416" src="https://github.com/user-attachments/assets/881f5948-2555-42b4-8bef-16b631607391" />

---

### Fase 6 · Exposición con Ingress (ALB)
Se creó el recurso `Ingress` (`ingressClassName: alb`, `scheme: internet-facing`) enrutando `/` hacia `andes-frontend` y `/api` hacia `andes-api`.

<img width="925" height="473" alt="Captura de pantalla 2026-12-03 213251" src="https://github.com/user-attachments/assets/dd85a571-603f-46af-a515-a0c2571ad6a1" />

---

### Fase 7 · Escalado automático (HPA)
Se configuró el `HorizontalPodAutoscaler` `andes-api-hpa` (mínimo 2, máximo 6 réplicas, objetivo 60 % de CPU) y se ejecutó una prueba de carga con `k6` (`load-test/load.js`) durante 4 minutos.

<img width="816" height="497" alt="Captura de pantalla 2026-12-03 192048" src="https://github.com/user-attachments/assets/15f0a47c-1e42-4e4d-bfe6-55b5a8537426" />

<img width="718" height="845" alt="Captura de pantalla 2026-12-03 192117" src="https://github.com/user-attachments/assets/5056fc31-3fe8-4a71-9e19-9201c1df4f58" />

---

### Fase 8 · Actualización sin cortes y Rollback
Se publicó `v1.1.0` de la API con `RollingUpdate` (`maxUnavailable: 0`, `maxSurge: 1`) mientras corría un bucle continuo de peticiones sin cortes. Luego se desplegó `v1.2.0-roto`, se diagnosticó el fallo `ErrImagePull`/`ImagePullBackOff` y se revirtió con `kubectl rollout undo`.

<img width="1152" height="92" alt="Captura de pantalla 2026-12-03 213726" src="https://github.com/user-attachments/assets/965eab4d-9666-4d60-8c1c-23514e864659" />

<img width="986" height="353" alt="Captura de pantalla 2026-12-03 213735" src="https://github.com/user-attachments/assets/9acff393-8a8a-4adc-a8fd-45654d320496" />

<img width="1200" height="352" alt="Captura de pantalla 2026-12-03 213803" src="https://github.com/user-attachments/assets/ce4b0adf-6dbb-486d-b482-fc9de4de5154" />

<img width="915" height="616" alt="Captura de pantalla 2026-12-03 213846" src="https://github.com/user-attachments/assets/780d336d-bbc7-4de2-a9af-dcdd1083a434" />

<img width="1342" height="642" alt="Captura de pantalla 2026-12-03 213903" src="https://github.com/user-attachments/assets/d6db21a7-818f-45d0-bf6a-5c002d511f68" />

<img width="1000" height="442" alt="Captura de pantalla 2026-12-03 215126" src="https://github.com/user-attachments/assets/f50d961b-da86-492e-852b-5ef2e42388b3" />

---

### Fase 9 · CI/CD, Observabilidad y Limpieza
Se configuró el pipeline en GitHub Actions (`.github/workflows/deploy.yml`), se habilitaron los logs hacia Amazon CloudWatch con `aws-for-fluent-bit` y finalmente se destruyó toda la infraestructura con `terraform destroy`.

> **[AQUÍ ADJUNTAR CAPTURA 16: Ejecución exitosa del pipeline en GitHub Actions]**

<img width="1065" height="386" alt="Captura de pantalla 2026-12-03 215106" src="https://github.com/user-attachments/assets/422f8fc6-6426-47a2-a214-717e18810476" />

<img width="905" height="645" alt="Captura de pantalla 2026-12-03 215256" src="https://github.com/user-attachments/assets/5e6dbf1b-183f-4887-91e3-eede3098dd4c" />

---

## 3. Preguntas de Comprensión

### 1. ¿Por qué los nodos están en subredes privadas y qué función cumple el NAT Gateway? ¿Qué dejaría de funcionar si lo eliminas con el clúster activo?
- Los nodos worker viven en **subredes privadas** para no tener IP pública ni quedar expuestos directamente a ataques desde Internet; solo el **ALB** y el **NAT Gateway** residen en subredes públicas.
- El **NAT Gateway** permite que los nodos y pods en subredes privadas inicien conexiones salientes hacia Internet (egreso) sin aceptar conexiones entrantes.
- **Si se elimina con el clúster activo:** los nodos pierden salida a Internet. Dejarían de funcionar el *pull* de imágenes desde registros externos, la descarga de charts Helm, las actualizaciones del sistema operativo del nodo y la comunicación saliente hacia APIs externas de AWS si no existen VPC Endpoints.

### 2. Quita los `requests` de CPU del Deployment de `api`. ¿El HPA sigue escalando? Explica por qué y demuéstralo.
- **No, el HPA deja de escalar** y muestra `cpu: <unknown>/60%` en la columna `TARGETS`.
- **Por qué:** al usar `type: Utilization` (`averageUtilization: 60`), Kubernetes calcula el porcentaje dividiendo el uso actual de CPU (reportado por `metrics-server`) entre `resources.requests.cpu`. Sin `requests.cpu`, no existe denominador para calcular el porcentaje y el controlador HPA no puede tomar decisiones de escalado.

> **[AQUÍ ADJUNTAR CAPTURA 20: Salida de `kubectl get hpa -n andes-prod` mostrando `cpu: <unknown>/60%` tras quitar `requests.cpu`]**

### 3. Borra el pod de la base de datos. ¿Se pierden los productos? ¿Qué objetos de Kubernetes lo evitan y cómo?
- **No se pierden los productos.**
- **Objetos que lo evitan:**
  1. **`StatefulSet` (`postgres-db`):** detecta que falta `postgres-db-0` y lo recrea manteniendo su identidad estable.
  2. **`PersistentVolumeClaim` (`postgres-data-postgres-db-0`) y `PersistentVolume` (EBS `gp3`):** el almacenamiento persiste fuera del ciclo de vida del pod; al recrearse, Kubernetes vuelve a montar el mismo volumen EBS con todos los datos intactos.
  3. **`Service` headless (`postgres-db`):** conserva el nombre DNS interno para que la API vuelva a conectarse automáticamente.

> **[AQUÍ ADJUNTAR CAPTURA 21: Salida de `kubectl delete pod postgres-db-0 -n andes-prod`, pod recreado `1/1 Running` y productos intactos en la web/API]**

### 4. ¿Qué diferencia hay entre `readinessProbe` y `livenessProbe`? ¿Qué pasaría en tu aplicación si configuras mal cada una?
- **`readinessProbe`:** indica si el pod está **listo para recibir tráfico**. Si falla, Kubernetes retira su IP de los `Endpoints` del `Service` (y del Target Group del ALB), pero **no** reinicia el contenedor. *Si se configura mal:* los pods quedan `0/1 Ready`, no reciben tráfico y el ALB responde `502/503` aunque la app funcione.
- **`livenessProbe`:** indica si el proceso sigue **vivo**. Si falla repetidamente, Kubernetes **mata y reinicia el contenedor**. *Si se configura mal* (por ejemplo, `initialDelaySeconds` demasiado corto): el contenedor entra en un bucle infinito de reinicios (`CrashLoopBackOff`) antes de terminar de arrancar.

### 5. ¿Por qué usar IRSA (o Pod Identity) y OIDC en lugar de llaves de acceso de AWS, tanto en el clúster como en el pipeline?
- Las **llaves de acceso estáticas** (`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`) no caducan automáticamente y, si se filtran en Git o en un contenedor, dan acceso permanente hasta su rotación manual.
- **IRSA / Pod Identity** y **OIDC** entregan **credenciales temporales de corta duración** vía `AWS STS` (`AssumeRoleWithWebIdentity`) ligadas a una identidad específica (`ServiceAccount` o repositorio/rama concreta), aplicando el principio de **mínimo privilegio** sin guardar secretos fijos.

### 6. ¿Cuánto costaría tu ambiente encendido 24/7 durante un mes y qué dos cambios harías para reducir ese costo?
Estimación mensual en `us-east-1` (730 horas/mes):
- **Plano de control Amazon EKS:** $0.10/h × 730 h = **$73.00/mes**.
- **2 nodos EC2 `c7i-flex.large`:** ~$0.089/h × 2 × 730 h ≈ **$129.94/mes**.
- **1 NAT Gateway:** $0.045/h × 730 h = **$32.85/mes** (+ datos procesados).
- **1 Application Load Balancer (ALB):** $0.0225/h × 730 h ≈ **$16.43/mes** (+ LCU).
- **Volumen EBS `gp3` (5 GiB):** $0.08/GB-mes × 5 = **$0.40/mes**.
- **Total estimado 24/7:** **~$252–$260 USD/mes**.

**Dos cambios para reducir el costo:**
1. Usar **instancias Spot** (o `t3.small` en entornos no productivos) en el Managed Node Group para reducir el cómputo entre **60 % y 70 %**.
2. **Apagar/destruir clústeres de desarrollo fuera de horario laboral** y utilizar **VPC Endpoints** para S3/ECR para evitar costos de tráfico por el NAT Gateway.

---

## 4. Problemas Encontrados y Cómo se Resolvieron

1. **Restricciones de IAM en AWS Academy (`voclabs`):** el módulo comunitario `terraform-aws-modules/eks` fallaba con `AccessDenied` en `iam:GetRole` y `voclabs` bloqueaba `iam:CreateOpenIDConnectProvider` / `iam:TagPolicy`. **Solución:** se reemplazó por recursos nativos (`aws_eks_cluster`, `aws_eks_node_group`) utilizando el rol preexistente `LabRole`.
2. **Límite de Elastic IPs (`AddressLimitExceeded`):** existían 5 EIPs sin asociar en la cuenta. **Solución:** se liberó una EIP sin uso con `aws ec2 release-address` para crear el NAT Gateway.
3. **Fallo de `ebs-csi-controller` por IMDSv2 (`StatusCode: 401`):** los nodos con Amazon Linux 2023 tenían `HttpPutResponseHopLimit = 1`, impidiendo a los pods leer `LabRole`. **Solución:** se actualizó el límite de saltos a `2` (`--http-put-response-hop-limit 2`) en las instancias EC2 del clúster.
4. **Contenedores no-root en Kubernetes (`CreateContainerConfigError` y `/run/nginx.pid`):** `runAsNonRoot: true` requería UID numérico (`runAsUser: 100` en API y `101` en Frontend) y Nginx necesitaba escribir su PID en `/tmp/nginx.pid`. **Solución:** se agregaron los UIDs en los Deployment y se ajustó el `Dockerfile` de `frontend`.
