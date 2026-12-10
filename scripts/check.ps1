param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("PP-010", "PP-011", "PP-012", "PP-013", "PP-014", "PP-023", "PP-029", "PP-037", "PP-038", "PP-039", "PP-048", "PP-062", "PP-063", "PP-064", "PP-065", "PP-066", "PP-067", "PP-068", "PP-069", "PP-070")]
    [string]$Ticket,

    [string]$EvidencePath
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $repoRoot
$isM5 = $Ticket -in @("PP-038", "PP-039")
$isDemo = $Ticket -in @("PP-062", "PP-063", "PP-064", "PP-065", "PP-066")
$isUi = $Ticket -eq "PP-066"
$isLocalHybrid = $Ticket -eq "PP-068"
$isLocalHybridEvaluation = $Ticket -eq "PP-069"
$isLocalHybridFinal = $Ticket -eq "PP-070"

if ([string]::IsNullOrWhiteSpace($EvidencePath)) {
    $evidenceMilestone = if ($Ticket -in @("PP-067", "PP-068", "PP-069", "PP-070")) { "local_hybrid" } elseif ($isUi) { "ui" } elseif ($isDemo) { "demo" } elseif ($isM5) { "m5" } elseif ($Ticket -in @("PP-029", "PP-037", "PP-048")) { "m4" } elseif ($Ticket -in @("PP-012", "PP-013", "PP-014")) { "m2" } else { "m1" }
    $EvidencePath = "docs/evidence/$evidenceMilestone/$Ticket.txt"
}
$evidenceFile = Join-Path $repoRoot $EvidencePath
$evidenceDirectory = Split-Path -Parent $evidenceFile
New-Item -ItemType Directory -Force -Path $evidenceDirectory | Out-Null

$transcriptStarted = $false
try {
    Start-Transcript -Path $evidenceFile -Force | Out-Null
    $transcriptStarted = $true

    $uvPath = Join-Path $repoRoot ".tools/bin/uv.exe"
    if (-not (Test-Path -LiteralPath $uvPath -PathType Leaf)) {
        $uvCommand = Get-Command uv.exe -ErrorAction SilentlyContinue
        if (-not $uvCommand) {
            throw "uv is not available. Install the release pinned in tooling/uv.version and retry."
        }
        $uvPath = $uvCommand.Source
    }

    $expectedUv = (Get-Content -LiteralPath (Join-Path $repoRoot "tooling/uv.version") -Raw).Trim()
    $actualUv = (& $uvPath --version | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $actualUv -notmatch "^uv $([regex]::Escape($expectedUv))(\s|$)") {
        throw "Expected uv $expectedUv; found '$actualUv'."
    }
    Write-Output "uv: $actualUv"

    $npmPath = Join-Path $repoRoot ".tools/npm/node_modules/.bin/npm.cmd"
    if (-not (Test-Path -LiteralPath $npmPath -PathType Leaf)) {
        $npmPath = Join-Path $env:ProgramFiles "nodejs/npm.cmd"
    }
    if (-not (Test-Path -LiteralPath $npmPath -PathType Leaf)) {
        $npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue
        if (-not $npmCommand) {
            throw "npm.cmd is not available."
        }
        $npmPath = $npmCommand.Source
    }

    $nodeVersionText = (& node --version | Out-String).Trim().TrimStart("v")
    if ($LASTEXITCODE -ne 0 -or [version]$nodeVersionText -lt [version]"22.22.0") {
        throw "Node.js 22.22.0 or newer is required; found '$nodeVersionText'."
    }
    $npmVersion = (& $npmPath --version | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $npmVersion -ne "11.20.0") {
        throw "npm 11.20.0 is pinned for this setup; found '$npmVersion'."
    }
    Write-Output "Node.js: $nodeVersionText"
    Write-Output "npm: $npmVersion"

    $env:UV_CACHE_DIR = Join-Path $repoRoot ".tools/cache"
    $env:UV_PYTHON_INSTALL_DIR = Join-Path $repoRoot ".tools/python"
    $env:npm_config_cache = Join-Path $repoRoot ".tools/npm-cache"
    $pytestTempRoot = Join-Path $repoRoot ".tools/pytest-temp"
    New-Item -ItemType Directory -Force -Path $pytestTempRoot | Out-Null
    $env:TEMP = $pytestTempRoot
    $env:TMP = $pytestTempRoot
    $env:TMPDIR = $pytestTempRoot
    $pytestBase = Join-Path $pytestTempRoot ("$Ticket-" + [guid]::NewGuid().ToString("N"))
    $uvRun = @("run", "--locked")
    if ($isM5 -or $isDemo -or $isLocalHybrid -or $isLocalHybridEvaluation -or $isLocalHybridFinal) {
        $uvRun += "--offline"
    }
    if ($isLocalHybrid -or $isLocalHybridEvaluation -or $isLocalHybridFinal) {
        $uvRun += @("--group", "local-hybrid")
    }
    $pythonVersion = (& $uvPath @uvRun python --version | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $pythonVersion -notmatch "^Python 3\.12\.") {
        throw "CPython 3.12 is required; found '$pythonVersion'."
    }
    Write-Output "Python: $pythonVersion"

    function Invoke-ExternalCheck {
        param(
            [Parameter(Mandatory = $true)][string]$Name,
            [Parameter(Mandatory = $true)][string]$FilePath,
            [Parameter(Mandatory = $true)][string[]]$Arguments
        )

        Write-Output "`n===== $Name ====="
        if ($isM5 -or $isDemo) {
            Write-Output ("Command arguments: " + (ConvertTo-Json -InputObject (@($FilePath) + $Arguments) -Compress))
        }
        & $FilePath @Arguments
        $exitCode = $LASTEXITCODE
        if ($isM5 -or $isDemo) {
            Write-Output "Exit code: $exitCode"
        }
        if ($exitCode -ne 0) {
            throw "$Name failed with exit code $exitCode."
        }
    }

    function Invoke-BanditCheck {
        param([Parameter(Mandatory = $true)][string]$Name)

        $previousLocalAppData = $env:LOCALAPPDATA
        $env:LOCALAPPDATA = Join-Path $repoRoot ".tools/cache/appdata"
        New-Item -ItemType Directory -Force -Path $env:LOCALAPPDATA | Out-Null
        try {
            Invoke-ExternalCheck -Name $Name -FilePath $uvPath -Arguments ($uvRun + @("bandit", "-r", "productpulse"))
        } finally {
            $env:LOCALAPPDATA = $previousLocalAppData
        }
    }

    switch ($Ticket) {
        "PP-010" {
            $pythonTests = @(
                "tests/test_settings.py",
                "tests/test_logging_config.py",
                "tests/test_database.py",
                "tests/test_health.py",
                "tests/test_migrations.py",
                "tests/test_worker_entry.py"
            )
            Invoke-ExternalCheck -Name "PP-010 pytest / FastAPI TestClient" -FilePath $uvPath -Arguments (@("run", "--locked", "pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase) + $pythonTests)
            Invoke-ExternalCheck -Name "PP-010 Vitest / React Testing Library" -FilePath $npmPath -Arguments @("run", "test")
            Invoke-ExternalCheck -Name "PP-010 frontend production build" -FilePath $npmPath -Arguments @("run", "build")
            Invoke-BanditCheck -Name "PP-010 Bandit"
            Invoke-ExternalCheck -Name "PP-010 pip-audit" -FilePath $uvPath -Arguments @("run", "--locked", "pip-audit")
            Invoke-ExternalCheck -Name "PP-010 npm audit" -FilePath $npmPath -Arguments @("audit")
        }
        "PP-011" {
            Invoke-ExternalCheck -Name "PP-011 deterministic synthetic corpus generation" -FilePath $uvPath -Arguments @("run", "--locked", "python", "-m", "productpulse.datasets.generate", "--output", "data/dev")
            Invoke-ExternalCheck -Name "PP-011 pytest" -FilePath $uvPath -Arguments @("run", "--locked", "pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase, "tests/test_synthetic_data.py")
            Invoke-BanditCheck -Name "PP-011 Bandit"
            Invoke-ExternalCheck -Name "PP-011 pip-audit" -FilePath $uvPath -Arguments @("run", "--locked", "pip-audit")
        }
        "PP-012" {
            $pythonTests = @(
                "tests/test_settings.py",
                "tests/test_logging_config.py",
                "tests/test_database.py",
                "tests/test_health.py",
                "tests/test_migrations.py",
                "tests/test_auth.py"
            )
            Invoke-ExternalCheck -Name "PP-012 pytest / FastAPI TestClient" -FilePath $uvPath -Arguments (@("run", "--locked", "pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase) + $pythonTests)
            Invoke-ExternalCheck -Name "PP-012 Vitest / React Testing Library" -FilePath $npmPath -Arguments @("run", "test")
            Invoke-ExternalCheck -Name "PP-012 frontend production build" -FilePath $npmPath -Arguments @("run", "build")
            Invoke-BanditCheck -Name "PP-012 Bandit"
            Invoke-ExternalCheck -Name "PP-012 pip-audit" -FilePath $uvPath -Arguments @("run", "--locked", "pip-audit")
            Invoke-ExternalCheck -Name "PP-012 npm audit" -FilePath $npmPath -Arguments @("audit")
        }
        "PP-013" {
            $pythonTests = @(
                "tests/test_settings.py",
                "tests/test_logging_config.py",
                "tests/test_database.py",
                "tests/test_health.py",
                "tests/test_migrations.py",
                "tests/test_auth.py",
                "tests/test_ingestion_preview.py"
            )
            Invoke-ExternalCheck -Name "PP-013 pytest / FastAPI TestClient" -FilePath $uvPath -Arguments (@("run", "--locked", "pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase) + $pythonTests)
            Invoke-ExternalCheck -Name "PP-013 Vitest / React Testing Library" -FilePath $npmPath -Arguments @("run", "test")
            Invoke-ExternalCheck -Name "PP-013 frontend production build" -FilePath $npmPath -Arguments @("run", "build")
            Invoke-BanditCheck -Name "PP-013 Bandit"
            Invoke-ExternalCheck -Name "PP-013 pip-audit" -FilePath $uvPath -Arguments @("run", "--locked", "pip-audit")
            Invoke-ExternalCheck -Name "PP-013 npm audit" -FilePath $npmPath -Arguments @("audit")
        }
        "PP-014" {
            Invoke-ExternalCheck -Name "PP-014 pytest / FastAPI TestClient" -FilePath $uvPath -Arguments @("run", "--locked", "pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase)
            Invoke-ExternalCheck -Name "PP-014 Vitest / React Testing Library" -FilePath $npmPath -Arguments @("run", "test")
            Invoke-ExternalCheck -Name "PP-014 frontend production build" -FilePath $npmPath -Arguments @("run", "build")
            Invoke-BanditCheck -Name "PP-014 Bandit"
            Invoke-ExternalCheck -Name "PP-014 pip-audit" -FilePath $uvPath -Arguments @("run", "--locked", "pip-audit")
            Invoke-ExternalCheck -Name "PP-014 npm audit" -FilePath $npmPath -Arguments @("audit")
        }
        "PP-023" {
            Invoke-ExternalCheck -Name "PP-023 pytest" -FilePath $uvPath -Arguments @("run", "--locked", "pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase, "tests/test_incident_logic.py")
            Invoke-BanditCheck -Name "PP-023 Bandit"
            Invoke-ExternalCheck -Name "PP-023 pip-audit" -FilePath $uvPath -Arguments @("run", "--locked", "pip-audit")
        }
        "PP-029" {
            $securityTests = @(
                "tests/test_auth.py",
                "tests/test_conflict_resolution.py",
                "tests/test_ingestion_confirmation.py",
                "tests/test_ingestion_preview.py",
                "tests/test_ingestion_reports.py",
                "tests/test_ingestion_retries.py",
                "tests/test_linkage_reconciliation.py"
            )
            Invoke-ExternalCheck -Name "PP-029 focused authentication and Admin-boundary pytest" -FilePath $uvPath -Arguments (@("run", "--locked", "pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase) + $securityTests)
            Invoke-ExternalCheck -Name "PP-029 full backend regression pytest" -FilePath $uvPath -Arguments @("run", "--locked", "pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase)
            Invoke-BanditCheck -Name "PP-029 Bandit"
            Invoke-ExternalCheck -Name "PP-029 pip-audit" -FilePath $uvPath -Arguments @("run", "--locked", "pip-audit")
        }
        "PP-037" {
            Invoke-ExternalCheck -Name "PP-037 existing user-management API pytest" -FilePath $uvPath -Arguments @("run", "--locked", "pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase, "tests/test_auth.py")
            Invoke-ExternalCheck -Name "PP-037 targeted Vitest / React Testing Library" -FilePath $npmPath -Arguments @("run", "test", "--", "frontend/src/UserManagement.test.tsx")
            Invoke-ExternalCheck -Name "PP-037 full Vitest / React Testing Library" -FilePath $npmPath -Arguments @("run", "test")
            Invoke-ExternalCheck -Name "PP-037 frontend type-check and production build" -FilePath $npmPath -Arguments @("run", "build")
            Invoke-ExternalCheck -Name "PP-037 npm audit" -FilePath $npmPath -Arguments @("audit")
        }
        "PP-038" {
            $taxonomyTests = @(
                "tests/test_taxonomy_api.py",
                "tests/test_migrations.py",
                "tests/test_auth.py",
                "tests/test_linkage_reconciliation.py"
            )
            Invoke-ExternalCheck -Name "PP-038 taxonomy, migration and API regression" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase) + $taxonomyTests)
        }
        "PP-039" {
            $taxonomyTests = @("tests/test_taxonomy_activation.py", "tests/test_taxonomy_api.py", "tests/test_migrations.py")
            Invoke-ExternalCheck -Name "PP-039 taxonomy activation and migration regression" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase) + $taxonomyTests)
        }
        "PP-048" {
            Invoke-ExternalCheck -Name "PP-048 existing conflict API pytest" -FilePath $uvPath -Arguments @("run", "--locked", "pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase, "tests/test_conflict_resolution.py")
            Invoke-ExternalCheck -Name "PP-048 targeted Vitest / React Testing Library" -FilePath $npmPath -Arguments @("run", "test", "--", "frontend/src/ConflictReview.test.tsx")
            Invoke-ExternalCheck -Name "PP-048 full Vitest / React Testing Library" -FilePath $npmPath -Arguments @("run", "test")
            Invoke-ExternalCheck -Name "PP-048 frontend type-check and production build" -FilePath $npmPath -Arguments @("run", "build")
            Invoke-ExternalCheck -Name "PP-048 npm audit" -FilePath $npmPath -Arguments @("audit")
        }
        "PP-062" {
            $demoBackendTests = @(
                "tests/test_local_demo_classifier.py",
                "tests/test_demo_ingestion.py",
                "tests/test_demo_taxonomy_bootstrap.py",
                "tests/test_demo_worker.py",
                "tests/test_demo_migrations.py",
                "tests/test_ingestion_confirmation.py",
                "tests/test_ingestion_preview.py",
                "tests/test_worker_runtime.py",
                "tests/test_worker_entry.py",
                "tests/test_taxonomy_api.py",
                "tests/test_taxonomy_activation.py"
            )
            Invoke-ExternalCheck -Name "PP-062 LOCAL_DEMO ingestion, classifier, worker, bootstrap and migration pytest" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase) + $demoBackendTests)
            Invoke-ExternalCheck -Name "PP-062 local OpenAPI contract test" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase, "tests/test_api_spec_contract.py"))
            Invoke-BanditCheck -Name "PP-062 Bandit"
        }
        "PP-063" {
            $demoReadTests = @(
                "tests/test_demo_read_apis.py",
                "tests/test_demo_dashboard_metrics.py",
                "tests/test_provisional_demo_trends.py",
                "tests/test_demo_worker.py",
                "tests/test_demo_migrations.py"
            )
            Invoke-ExternalCheck -Name "PP-063 database-backed read API pytest" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase) + $demoReadTests)
            Invoke-ExternalCheck -Name "PP-063 local OpenAPI read contract pytest" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase, "tests/test_api_spec_contract.py"))
        }
        "PP-064" {
            $demoUiTests = @("frontend/src/DemoDashboard.test.tsx", "frontend/src/DemoExplorer.test.tsx", "frontend/src/App.test.tsx")
            Invoke-ExternalCheck -Name "PP-064 Vite proxy and backend security pytest" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase, "tests/test_vite_proxy_contract.py", "tests/test_demo_security.py"))
            Invoke-ExternalCheck -Name "PP-064 Vitest / React Testing Library" -FilePath $npmPath -Arguments (@("run", "test", "--") + $demoUiTests)
            Invoke-ExternalCheck -Name "PP-064 frontend type-check and production build" -FilePath $npmPath -Arguments @("run", "build")
        }
        "PP-065" {
            Invoke-ExternalCheck -Name "PP-065 full backend regression including migrations and worker startup" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-v", "-p", "no:cacheprovider", "--basetemp", $pytestBase))
            Invoke-ExternalCheck -Name "PP-065 full Vitest / React Testing Library" -FilePath $npmPath -Arguments @("run", "test")
            Invoke-ExternalCheck -Name "PP-065 frontend type-check and production build" -FilePath $npmPath -Arguments @("run", "build")
            Invoke-ExternalCheck -Name "PP-065 local OpenAPI contract test" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase, "tests/test_api_spec_contract.py"))
            Invoke-BanditCheck -Name "PP-065 Bandit"
        }
        "PP-066" {
            Invoke-ExternalCheck -Name "PP-066 full backend regression including migrations and worker startup" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-v", "-p", "no:cacheprovider", "--basetemp", $pytestBase))
            Invoke-ExternalCheck -Name "PP-066 full Vitest / React Testing Library" -FilePath $npmPath -Arguments @("run", "test")
            Invoke-ExternalCheck -Name "PP-066 frontend type-check and production build" -FilePath $npmPath -Arguments @("run", "build")
            Invoke-ExternalCheck -Name "PP-066 local OpenAPI contract test" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase, "tests/test_api_spec_contract.py"))
            Invoke-BanditCheck -Name "PP-066 Bandit"
        }
        "PP-067" {
            $ingestionTests = @(
                "tests/test_embedded_references.py",
                "tests/test_ingestion_preview.py",
                "tests/test_ingestion_confirmation.py",
                "tests/test_conflict_resolution.py",
                "tests/test_linkage_reconciliation.py",
                "tests/test_auth.py",
                "tests/test_migrations.py",
                "tests/test_demo_migrations.py"
            )
            Invoke-ExternalCheck -Name "PP-067 embedded-reference and ingestion regression pytest" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase) + $ingestionTests)
            Invoke-ExternalCheck -Name "PP-067 OpenAPI contract pytest" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase, "tests/test_api_spec_contract.py"))
            Invoke-ExternalCheck -Name "PP-067 targeted frontend mapping and outcome rendering test" -FilePath $npmPath -Arguments @("run", "test", "--", "src/App.test.tsx")
            Invoke-ExternalCheck -Name "PP-067 frontend type-check and production build" -FilePath $npmPath -Arguments @("run", "build")
        }
        "PP-068" {
            $hybridBackendTests = @(
                "tests/test_local_hybrid_classifier.py",
                "tests/test_hybrid_confirmation.py",
                "tests/test_hybrid_worker.py",
                "tests/test_worker_runtime.py",
                "tests/test_worker_entry.py",
                "tests/test_settings.py",
                "tests/test_migrations.py",
                "tests/test_demo_migrations.py",
                "tests/test_demo_worker.py",
                "tests/test_ingestion_confirmation.py",
                "tests/test_auth.py"
            )
            Invoke-ExternalCheck -Name "PP-068 pinned local-hybrid import smoke" -FilePath $uvPath -Arguments ($uvRun + @("python", "-c", "import importlib.metadata as m; expected={'numpy':'2.5.5','sentence-transformers':'6.3.0','torch':'2.9.1+cpu','transformers':'5.1.0'}; actual={name:m.version(name) for name in expected}; print(actual); assert actual == expected"))
            Invoke-ExternalCheck -Name "PP-068 backend, acknowledgement, classifier, worker and migration pytest" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase) + $hybridBackendTests)
            Invoke-ExternalCheck -Name "PP-068 explicit setup and artifact hash tests" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", ("${pytestBase}-setup"), "tests/test_local_hybrid_model.py", "-k", "not explicitly_configured"))
            Invoke-ExternalCheck -Name "PP-068 OpenAPI contract pytest" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase, "tests/test_api_spec_contract.py"))
            $hybridModelDirectory = Join-Path $repoRoot ".tools/models/pp068-all-minilm-l6-v2"
            if (Test-Path -LiteralPath $hybridModelDirectory -PathType Container) {
                $previousHybridModelDirectory = $env:PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR
                $env:PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR = $hybridModelDirectory
                try {
                    Write-Output "Explicit model setup command: python -m productpulse.setup_local_hybrid_model --model-dir .tools/models/pp068-all-minilm-l6-v2"
                    Invoke-ExternalCheck -Name "PP-068 installed model revision and hash verification" -FilePath $uvPath -Arguments ($uvRun + @("python", "-c", "import os; from pathlib import Path; from productpulse.local_hybrid_model import MODEL_FILE_SHA256, verify_model_directory; state=verify_model_directory(Path(os.environ['PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR'])); print({'state':state.state,'revision':state.revision,'model_sha256':MODEL_FILE_SHA256}); assert state.state == 'READY'"))
                    Invoke-ExternalCheck -Name "PP-068 real pinned-model offline embedding smoke" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", ("${pytestBase}-model"), "tests/test_local_hybrid_model.py::test_explicitly_configured_pinned_model_loads_and_embeds_offline"))
                } finally {
                    $env:PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR = $previousHybridModelDirectory
                }
            } else {
                Write-Output "Real pinned-model smoke not run: no model was explicitly set up at .tools/models/pp068-all-minilm-l6-v2."
            }
            Invoke-BanditCheck -Name "PP-068 Bandit"
        }
        "PP-069" {
            $evaluationTests = @(
                "tests/test_local_hybrid_evaluation.py",
                "tests/test_local_hybrid_classifier.py",
                "tests/test_hybrid_confirmation.py",
                "tests/test_hybrid_worker.py"
            )
            Invoke-ExternalCheck -Name "PP-069 fixture, leakage, paired metrics, calibration and provider isolation pytest" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", $pytestBase) + $evaluationTests)
            $hybridModelDirectory = Join-Path $repoRoot ".tools/models/pp068-all-minilm-l6-v2"
            if (-not (Test-Path -LiteralPath $hybridModelDirectory -PathType Container)) {
                throw "PP-069 requires the explicitly prepared PP-068 pinned local model."
            }
            $previousHybridModelDirectory = $env:PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR
            $env:PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR = $hybridModelDirectory
            $env:HF_HUB_OFFLINE = "1"
            $env:TRANSFORMERS_OFFLINE = "1"
            try {
                Invoke-ExternalCheck -Name "PP-069 five-fold LOCAL_DEMO versus LOCAL_HYBRID development evaluation" -FilePath $uvPath -Arguments ($uvRun + @("python", "scripts/evaluate_local_hybrid.py"))
            } finally {
                $env:PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR = $previousHybridModelDirectory
                Remove-Item Env:HF_HUB_OFFLINE -ErrorAction SilentlyContinue
                Remove-Item Env:TRANSFORMERS_OFFLINE -ErrorAction SilentlyContinue
            }
            Invoke-BanditCheck -Name "PP-069 Bandit"
        }
        "PP-070" {
            Invoke-ExternalCheck -Name "PP-070 reproducible synthetic Reviews-v2 and Returns-v2 sample generation" -FilePath $uvPath -Arguments ($uvRun + @("python", "scripts/generate_local_hybrid_samples.py"))
            Invoke-ExternalCheck -Name "PP-070 full backend regression including prior tickets and end-to-end workflows" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-v", "-p", "no:cacheprovider", "--basetemp", $pytestBase))
            Invoke-ExternalCheck -Name "PP-070 full Vitest / React Testing Library" -FilePath $npmPath -Arguments @("run", "test")
            Invoke-ExternalCheck -Name "PP-070 TypeScript check and production frontend build" -FilePath $npmPath -Arguments @("run", "build")
            Invoke-ExternalCheck -Name "PP-070 PP-067 through PP-070 OpenAPI contract" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", ("${pytestBase}-api"), "tests/test_api_spec_contract.py"))
            $hybridModelDirectory = Join-Path $repoRoot ".tools/models/pp068-all-minilm-l6-v2"
            if (-not (Test-Path -LiteralPath $hybridModelDirectory -PathType Container)) {
                throw "PP-070 requires the explicitly prepared PP-068 pinned local model."
            }
            $previousHybridModelDirectory = $env:PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR
            $env:PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR = $hybridModelDirectory
            $env:HF_HUB_OFFLINE = "1"
            $env:TRANSFORMERS_OFFLINE = "1"
            try {
                Invoke-ExternalCheck -Name "PP-070 local model revision/hash and offline embedding acceptance" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-q", "-p", "no:cacheprovider", "--basetemp", ("${pytestBase}-model"), "tests/test_local_hybrid_model.py"))
                Invoke-ExternalCheck -Name "PP-070 offline EV-06 comparative evaluation and calibration replay" -FilePath $uvPath -Arguments ($uvRun + @("python", "scripts/evaluate_local_hybrid.py"))
            } finally {
                $env:PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR = $previousHybridModelDirectory
                Remove-Item Env:HF_HUB_OFFLINE -ErrorAction SilentlyContinue
                Remove-Item Env:TRANSFORMERS_OFFLINE -ErrorAction SilentlyContinue
            }
            Invoke-BanditCheck -Name "PP-070 Bandit"
        }
    }

    if ($isM5) {
        Invoke-ExternalCheck -Name "$Ticket OpenAPI lint" -FilePath $npmPath -Arguments @("exec", "--offline", "--yes", "--package=@redocly/cli@2.82.0", "--", "redocly", "lint", "docs/API_SPEC.yaml")
        Invoke-BanditCheck -Name "$Ticket Bandit"
        Write-Output "`n===== governing document hashes (SHA-256) ====="
        foreach ($document in @("PRD", "API_SPEC", "DATA_MODEL", "AI_SPEC", "UI_SPEC", "DETECTION_SPEC", "SECURITY", "DECISION_REGISTER", "DEFINITION_OF_DONE")) {
            $extension = if ($document -eq "API_SPEC") { "yaml" } else { "md" }
            $relativePath = "docs/$document.$extension"
            $hash = (Get-FileHash -LiteralPath $relativePath -Algorithm SHA256).Hash.ToLowerInvariant()
            Write-Output "$hash  $relativePath"
        }
        $seedFixture = "tests/fixtures/apparel_taxonomy.json"
        $seedHash = (Get-FileHash -LiteralPath $seedFixture -Algorithm SHA256).Hash.ToLowerInvariant()
        Write-Output "$seedHash  $seedFixture"
    }

    Write-Output "`n===== source snapshot identity ====="
    & (Join-Path $PSScriptRoot "source-fingerprint.ps1")
    if ($LASTEXITCODE -ne 0) {
        throw "Source fingerprint failed with exit code $LASTEXITCODE."
    }
    if ($Ticket -eq "PP-039") {
        $fullBackendTemp = "${pytestBase}-full"
        Invoke-ExternalCheck -Name "PP-039 full backend regression including worker startup" -FilePath $uvPath -Arguments ($uvRun + @("pytest", "-v", "-p", "no:cacheprovider", "--basetemp", $fullBackendTemp))
    }
    Write-Output "`nTicket $Ticket local checks passed."
} catch {
    Write-Error $_
    exit 1
} finally {
    if ($transcriptStarted) {
        Stop-Transcript | Out-Null
    }
}

