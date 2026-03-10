$ErrorActionPreference = "Stop"

$image = "us-central1-docker.pkg.dev/galc-456314/cloud-run-source-deploy/insights-service"
$service = "insights-service"
$region = "us-central1"
$serviceAccount = "cloud-run-access-sa@galc-456314.iam.gserviceaccount.com"

docker buildx build --platform linux/amd64 -t $image .
docker push $image
gcloud run deploy $service `
  --image $image `
  --platform managed `
  --region $region `
  --allow-unauthenticated `
  --service-account $serviceAccount
