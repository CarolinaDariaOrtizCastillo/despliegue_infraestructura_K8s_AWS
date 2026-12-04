variable "aws_region" {
  description = "Región AWS donde se desplegará la infraestructura"
  type        = string
  default     = "us-east-1"
}

variable "project_tag" {
  description = "Etiqueta obligatoria Proyecto"
  type        = string
  default     = "AP7"
}

variable "student_lastname" {
  description = "Apellido del estudiante para nombrar el clúster (andes-eks-<apellido>)"
  type        = string
  default     = "estudiante"
}

variable "student_fullname" {
  description = "Nombre completo en formato <apellido-nombre> para la etiqueta Alumno"
  type        = string
  default     = "apellido-nombre"
}

variable "cluster_version" {
  description = "Versión de Kubernetes con soporte estándar vigente en Amazon EKS"
  type        = string
  default     = "1.31"
}

variable "node_instance_type" {
  description = "Tipo de instancia EC2 elegible en la capa gratuita (c7i-flex.large o t3.small)"
  type        = string
  default     = "c7i-flex.large"

  validation {
    condition     = contains(["c7i-flex.large", "t3.small"], var.node_instance_type)
    error_message = "Solo se permiten nodos c7i-flex.large o t3.small para mantener la elegibilidad de capa gratuita."
  }
}

variable "github_repo" {
  description = "Repositorio de GitHub en formato usuario/repositorio para el trust OIDC de GitHub Actions"
  type        = string
  default     = "usuario/andes-eks-estudiante"
}
