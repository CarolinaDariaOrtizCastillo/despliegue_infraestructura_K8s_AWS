# Andes Market · Infraestructura K8s en Amazon EKS (S09 · AP7)

Repositorio de la práctica calificada **S09 | AP7**: migración de la tienda en línea **Andes Market** a una arquitectura de 3 capas (`frontend`, `api`, `db`) sobre **Amazon EKS**, aprovisionada 100 % con **Terraform**, expuesta con **AWS Load Balancer Controller (ALB)**, escalada automáticamente con **HPA** y automatizada con **GitHub Actions + OIDC**.

> **Video demostrativo (5–8 min):** `[Enlace pendiente a YouTube no listado / Google Drive]`

---

## Estructura del repositorio

```text
andes-eks-<apellido>/
├── infra/              # Terraform: VPC (10.0.0.0/16), EKS, Node Group, ECR e IAM/OIDC
├── apps/
│   ├── frontend/       # Nginx no-root + catálogo web
│   └── api/            # API REST Node.js/Express (GET/POST /api/products)
├── k8s/                # Manifiestos Kubernetes (Namespace, SC gp3, DB, API, Frontend, Ingress, HPA)
├── .github/workflows/  # Pipeline CI/CD con GitHub Actions + OIDC
├── load-test/          # Script k6 para prueba de carga HPA
└── docs/               # Informe PDF, diagrama de arquitectura y respuestas
```

---

## 0. Práctica previa en local con `kind` (gratis)

Antes de crear recursos en AWS, valida las imágenes y manifiestos localmente:

```powershell
# 1. Crear clúster local
kind create cluster --name andes-local

# 2. Construir imágenes y cargarlas en kind
docker build -t andes-market/api:v1.0.0 ./apps/api
docker build -t andes-market/frontend:v1.0.0 ./apps/frontend
kind load docker-image andes-market/api:v1.0.0 --name andes-local
kind load docker-image andes-market/frontend:v1.0.0 --name andes-local

# 3. Aplicar manifiestos locales
kubectl apply -f k8s/00-namespace.yaml
kubectl apply -f k8s/01-storageclass-kind.yaml
kubectl create secret generic andes-db-secret -n andes-prod `
  --from-literal=POSTGRES_DB=andesmarket `
  --from-literal=POSTGRES_USER=andesuser `
  --from-literal=POSTGRES_PASSWORD=andespass_local
kubectl apply -f k8s/02-configmap.yaml
kubectl apply -f k8s/03-db.yaml

# (En pruebas locales, usa temporalmente image: andes-market/api:v1.0.0 y andes-market/frontend:v1.0.0)
# Al terminar la prueba local:
kind delete cluster --name andes-local
```

---

## 1. Despliegue completo en AWS (Fases 1 a 9)

### Fase 1 y 2 · Red base (VPC) y Clúster EKS con Terraform

1. Copia el archivo de variables y personalízalo con tu apellido, nombre y repositorio GitHub:
   ```powershell
   cd infra
   Copy-Item terraform.tfvars.example terraform.tfvars
   ```
2. Inicializa, valida y aplica Terraform:
   ```powershell
   terraform init
   terraform plan
   terraform apply
   ```
3. Configura `kubectl` con el clúster creado:
   ```powershell
   aws eks update-kubeconfig --region us-east-1 --name andes-eks-<tuapellido>
   kubectl get nodes -o wide
   ```

### Fase 3 · Complementos del clúster (Helm)

```powershell
# 1. metrics-server
helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/
helm repo update
helm upgrade --install metrics-server metrics-server/metrics-server -n kube-system

# 2. AWS Load Balancer Controller (usando el rol IRSA creado por Terraform)
helm repo add eks https://aws.github.io/eks-charts
helm repo update
$ALB_ROLE = terraform -chdir=infra output -raw alb_controller_role_arn
$VPC_ID   = terraform -chdir=infra output -raw vpc_id
helm upgrade --install aws-load-balancer-controller eks/aws-load-balancer-controller `
  -n kube-system `
  --set clusterName=andes-eks-<tuapellido> `
  --set serviceAccount.create=true `
  --set serviceAccount.name=aws-load-balancer-controller `
  --set "serviceAccount.annotations.eks\.amazonaws\.com/role-arn=$ALB_ROLE" `
  --set region=us-east-1 `
  --set vpcId=$VPC_ID

# Verificar complementos
kubectl get pods -n kube-system
kubectl top nodes
```

### Fase 4 · Construir y subir imágenes a Amazon ECR (`v1.0.0`)

```powershell
$ACCOUNT_ID = (aws sts get-caller-identity --query Account --output text)
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin "$ACCOUNT_ID.dkr.ecr.us-east-1.amazonaws.com"

$ECR_API = terraform -chdir=infra output -raw ecr_api_url
$ECR_FE  = terraform -chdir=infra output -raw ecr_frontend_url

docker build -t "${ECR_API}:v1.0.0" ./apps/api
docker push "${ECR_API}:v1.0.0"

docker build -t "${ECR_FE}:v1.0.0" ./apps/frontend
docker push "${ECR_FE}:v1.0.0"
```

### Fase 5 y 6 · Desplegar la aplicación y exponer con ALB

Actualiza `<ECR_API_URL>` y `<ECR_FRONTEND_URL>` en `k8s/04-api.yaml` y `k8s/05-frontend.yaml`, luego aplica:

```powershell
kubectl apply -f k8s/00-namespace.yaml
kubectl apply -f k8s/01-storageclass.yaml
kubectl create secret generic andes-db-secret -n andes-prod `
  --from-literal=POSTGRES_DB=andesmarket `
  --from-literal=POSTGRES_USER=andesuser `
  --from-literal=POSTGRES_PASSWORD='<PASSWORD_SEGURO>'
kubectl apply -f k8s/02-configmap.yaml
kubectl apply -f k8s/03-db.yaml
kubectl apply -f k8s/04-api.yaml
kubectl apply -f k8s/05-frontend.yaml
kubectl apply -f k8s/06-ingress.yaml
kubectl apply -f k8s/07-hpa.yaml

kubectl get all -n andes-prod
kubectl describe ingress andes-ingress -n andes-prod
```

### Fase 7 · Prueba de carga y HPA

En una terminal observa el HPA y en otra ejecuta `k6`:

```powershell
# Terminal 1
kubectl get hpa -n andes-prod -w

# Terminal 2
$ALB_URL = kubectl get ingress andes-ingress -n andes-prod -o jsonpath='{.status.loadBalancer.ingress[0].hostname}'
k6 run -e BASE_URL="http://$ALB_URL" load-test/load.js
```

### Fase 8 · Actualización sin cortes (`v1.1.0`) y Rollback (`v1.2.0`)

```powershell
# 1. Publicar v1.1.0 y actualizar sin cortes mientras corre un bucle de consultas
docker build -t "${ECR_API}:v1.1.0" ./apps/api
docker push "${ECR_API}:v1.1.0"
kubectl set env deployment/andes-api APP_VERSION=v1.1.0 -n andes-prod
kubectl set image deployment/andes-api api="${ECR_API}:v1.1.0" -n andes-prod
kubectl rollout status deployment/andes-api -n andes-prod

# 2. Desplegar v1.2.0 rota a propósito y diagnosticar
kubectl set image deployment/andes-api api="${ECR_API}:v1.2.0-roto" -n andes-prod
kubectl rollout status deployment/andes-api -n andes-prod --timeout=60s
kubectl get pods -n andes-prod
kubectl describe pod -l app=andes-api -n andes-prod

# 3. Revertir con rollback
kubectl rollout undo deployment/andes-api -n andes-prod
kubectl rollout history deployment/andes-api -n andes-prod
```

### Fase 9 · CI/CD (GitHub Actions + OIDC), Observabilidad y Destrucción

1. En tu repositorio de GitHub (`Settings -> Secrets and variables -> Actions`):
   - **Secret `AWS_ROLE_ARN`**: valor de `terraform -chdir=infra output -raw github_actions_role_arn`.
   - **Variable `EKS_CLUSTER_NAME`**: `andes-eks-<tuapellido>`.
2. Activar envío de logs a **CloudWatch** con `aws-for-fluent-bit`:
   ```powershell
   helm repo add eks https://aws.github.io/eks-charts
   helm upgrade --install aws-for-fluent-bit eks/aws-for-fluent-bit `
     -n kube-system `
     --set cloudWatchLogs.region=us-east-1 `
     --set cloudWatchLogs.logGroupName="/aws/eks/andes-eks-<tuapellido>/containers"
   ```
3. **Destruir toda la infraestructura al terminar** (muy importante para no consumir créditos ni recibir penalidad):
   ```powershell
   # Primero eliminar Ingress y PVCs para que el ALB y los volúmenes EBS se borren limpiamente
   kubectl delete -f k8s/06-ingress.yaml --ignore-not-found
   kubectl delete namespace andes-prod --ignore-not-found

   # Esperar ~1 minuto a que el ALB se elimine, luego destruir con Terraform
   cd infra
   terraform destroy -auto-approve
   ```
   Verifica en la consola de AWS que no queden **ALB**, **NAT Gateways**, **EKS Clusters** ni **volúmenes EBS** huérfanos.
