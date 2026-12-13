pipeline {
 	// Clean workspace before doing anything
    // deleteDir()
    agent { label 'docker-node' }

    stages {
        stage ('Install dependencies') {
            steps {
                sh "yarn"
            }
        }

        stage ('Clean') {
            steps {
                sh "yarn clean:all"
            }
        }
        
        stage ('Build') {
            steps {
                sh "yarn build:all"
                sh "ci/jenkins/bundle-zip.sh"
                sh "yarn workspace integration build"
                sh "ci/jenkins/bundle-integration.sh"
            }
            post {
                success {
                    archiveArtifacts artifacts: 'assets.zip, integration.tar.gz', fingerprint: true
                }
            }
        }
          
        stage('Release prod') {
            when { branch "release*" }

            environment {
                USER_CREDENTIALS = credentials('Jenkins-iot')
            }
   
            steps {
                script {
                    sh "ci/jenkins/release.sh"
                }
            }
        }

        stage('Release dev') {
            when { branch "develop*" }

            environment {
                USER_CREDENTIALS = credentials('Jenkins-iot')
            }
   
            steps {
                script {
                    sh "ci/jenkins/release-dev.sh"
                }
            }
        }


        stage('Building image prod') {
            when { branch "release*" }

            steps{
                script {
                    sh "ci/jenkins/docker-publish.sh"
                }
            }
        }

        stage('Building image dev') {
            when { branch "develop*" }

            steps{
                script {
                    sh "ci/jenkins/docker-publish-dev.sh"
                }
            }
        }

        stage('Building integration image prod') {
            when { branch "release*" }

            steps {
                sh "ci/jenkins/docker-publish-integration.sh latest"
            }
        }

        stage('Building integration image dev') {
            when { branch "develop*" }

            steps {
                sh "ci/jenkins/docker-publish-integration.sh latest-beta"
            }
        }

        stage('Deploy prod') {
            when { branch "release*" }
            environment {
                TRIGGER_API_KEY_FREE = credentials('docker-compose-trigger-api-key-free')
                TRIGGER_API_KEY = credentials('docker-compose-trigger-api-key')
            }

            steps {
               sh 'curl -X POST -H "X-API-Key: $TRIGGER_API_KEY_FREE" --ipv4 http://free.host.doma:8080/trigger/IOT-hosting-prod/iot-server'
               sh 'curl -X POST -H "X-API-Key: $TRIGGER_API_KEY" --ipv4 http://docker.host.doma:9020/trigger/IOT-bots-prod'
            }
        }

        stage('Deploy dev') {
            when { branch "develop*" }
            environment {
                TRIGGER_API_KEY = credentials('docker-compose-trigger-api-key')
            }

            steps {
                sh 'curl  -X POST -H  "X-API-Key: $TRIGGER_API_KEY" --ipv4 http://docker.host.doma:9020/trigger/IOT-hosting-dev/iot-server'
                sh 'curl  -X POST -H  "X-API-Key: $TRIGGER_API_KEY" --ipv4 http://docker.host.doma:9020/trigger/IOT-bots-dev'
            }
        }
    }
}
