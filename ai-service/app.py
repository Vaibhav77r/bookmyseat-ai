from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Any, Dict, List, Optional
import time

from models import fraud_model, pricing_model, rec_engine

app = FastAPI(
    title="BookMySeat AI — ML Inference Service",
    version="2.0.0",
    description="Python 3.12+ Scikit-learn, Pandas & NumPy microservice for fraud detection, dynamic pricing, and semantic recommendations.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

START_TIME = time.time()


class FraudRequest(BaseModel):
    userId: Optional[str] = None
    eventId: Optional[str] = None
    bookingsLast10m: int = 0
    paymentFailuresLast1h: int = 0
    distinctIps24h: int = 1
    requestsPerMin: float = 5.0
    accountAgeDays: float = 30.0
    avgCheckoutMs: float = 22000.0
    ticketsRequested: int = 2
    cardAttemptsLast1h: int = 1
    isVpnOrProxy: bool = False


class PricingRequest(BaseModel):
    eventId: str
    category: str = "movie"
    basePrice: float = Field(gt=0)
    popularityScore: float = 70.0
    totalSeats: int = Field(gt=0)
    remainingSeats: int = Field(ge=0)
    bookingVelocityPerHour: float = 2.0
    hoursToShow: float = 24.0


class RecommendationRequest(BaseModel):
    events: List[Dict[str, Any]]
    preferredGenres: List[str] = []
    preferredCity: str = ""
    bookedEventIds: List[str] = []
    browsedEventIds: List[str] = []
    contextText: str = ""
    limit: int = 6


@app.get("/health")
def health():
    return {
        "status": "UP",
        "service": "bookmyseat-ai-ml",
        "uptimeSec": round(time.time() - START_TIME, 1),
        "models": {
            "fraud": fraud_model.version,
            "pricing": pricing_model.version,
            "recommendations": rec_engine.semantic_backend,
        },
    }


@app.post("/ml/fraud/analyze")
def analyze_fraud(req: FraudRequest):
    return fraud_model.score(req.model_dump())


@app.post("/ml/pricing/recommend")
def recommend_pricing(req: PricingRequest):
    return pricing_model.recommend(req.model_dump())


@app.post("/ml/recommendations/rank")
def rank_recommendations(req: RecommendationRequest):
    return rec_engine.rank(req.model_dump())


@app.post("/ml/demand/predict")
def predict_demand(req: PricingRequest):
    result = pricing_model.recommend(req.model_dump())
    return {
        "eventId": req.eventId,
        "predictedDemandScore": result["predictedDemandScore"],
        "demandClassification": result["demandClassification"],
        "priceTrend": result["priceTrend"],
        "rationale": result["rationale"],
    }
