output "vpc_id" {
  description = "ID de la VPC creada"
  value       = module.vpc.vpc_id
}

output "public_subnets" {
  description = "IDs de las subredes públicas"
  value       = module.vpc.public_subnets
}

output "private_subnets" {
  description = "IDs de las subredes privadas"
  value       = module.vpc.private_subnets
}

output "cluster_name" {
  description = "Nombre del clúster Amazon EKS"
  value       = aws_eks_cluster.this.name
}

output "cluster_endpoint" {
  description = "Endpoint del API server de EKS"
  value       = aws_eks_cluster.this.endpoint
}

output "lab_role_arn" {
  description = "ARN de LabRole usado en AWS Academy"
  value       = data.aws_iam_role.lab_role.arn
}

output "ecr_frontend_url" {
  description = "URL del repositorio ECR para frontend"
  value       = aws_ecr_repository.frontend.repository_url
}

output "ecr_api_url" {
  description = "URL del repositorio ECR para api"
  value       = aws_ecr_repository.api.repository_url
}

output "configure_kubectl_command" {
  description = "Comando para configurar kubectl localmente"
  value       = "aws eks update-kubeconfig --region ${var.aws_region} --name ${aws_eks_cluster.this.name}"
}
