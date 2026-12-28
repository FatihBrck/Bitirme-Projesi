import os
from pathlib import Path
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, ConfigDict
from .services.analysis import analyze_image, models, _lock
from .services.matching import match_books
from .services.enrichment import enrich_bookcase

app = FastAPI(title='Raf CPU Model Servisi')
ROOT = Path(os.environ.get('MEDIA_ROOT', './data/media')).resolve()
ROOT.mkdir(parents=True, exist_ok=True)

class Analyze(BaseModel):
    model_config = ConfigDict(extra='forbid')
    jobId: str = Field(min_length=1, max_length=100)
    imageKey: str = Field(max_length=500)
    outputPrefix: str = Field(max_length=500)

class Match(BaseModel):
    references: list[dict] = Field(max_length=5000)
    observations: list[dict] = Field(max_length=5000)

class EnrichObservation(BaseModel):
    model_config = ConfigDict(extra='forbid')
    id: str = Field(min_length=1, max_length=100)
    ocrText: str = Field(default='', max_length=2000)

class Enrich(BaseModel):
    model_config = ConfigDict(extra='forbid')
    bookcaseId: str = Field(min_length=1, max_length=100)
    observations: list[EnrichObservation] = Field(max_length=5000)

@app.post('/enrich')
async def enrich(request: Enrich):
    try:
        return await enrich_bookcase(request.bookcaseId, [o.model_dump() for o in request.observations])
    except ValueError as e:
        raise HTTPException(422, 'Öneri girdisi geçersiz.') from e

@app.get('/health')
def health():
    return {'status': 'ok', 'device': 'cpu'}

@app.get('/ready')
def ready():
    try:
        with _lock:
            models()
        return {'ready': True, 'device': 'cpu'}
    except Exception as e:
        raise HTTPException(503, 'Model hazır değil: ' + str(e)) from e

@app.post('/analyze')
def analyze(request: Analyze):
    try:
        return analyze_image(ROOT, request.jobId, request.imageKey, request.outputPrefix)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    except Exception as e:
        raise HTTPException(503, 'Fotoğraf işlenemedi: ' + str(e)) from e

@app.post('/match')
def match(request: Match):
    try:
        return match_books(request.references, request.observations, ROOT)
    except (ValueError, KeyError) as e:
        raise HTTPException(422, 'Eşleştirme girdisi geçersiz: ' + str(e)) from e
