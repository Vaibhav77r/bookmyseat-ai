from fastapi.testclient import TestClient
from app import app

client = TestClient(app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "UP"


def test_fraud_low_vs_critical():
    low = client.post("/ml/fraud/analyze", json={
        "bookingsLast10m": 0, "paymentFailuresLast1h": 0, "distinctIps24h": 1,
        "requestsPerMin": 4, "accountAgeDays": 180, "avgCheckoutMs": 28000,
        "ticketsRequested": 2, "cardAttemptsLast1h": 1, "isVpnOrProxy": False,
    }).json()
    high = client.post("/ml/fraud/analyze", json={
        "bookingsLast10m": 8, "paymentFailuresLast1h": 5, "distinctIps24h": 7,
        "requestsPerMin": 95, "accountAgeDays": 0.2, "avgCheckoutMs": 700,
        "ticketsRequested": 10, "cardAttemptsLast1h": 8, "isVpnOrProxy": True,
    }).json()
    assert low["riskScore"] < 35
    assert low["riskCategory"] == "LOW"
    assert high["riskScore"] >= 80
    assert high["riskCategory"] == "CRITICAL"
    assert high["recommendedAction"] == "MANUAL_REVIEW"


def test_pricing_recommendation_requires_approval():
    res = client.post("/ml/pricing/recommend", json={
        "eventId": "evt_aurora", "category": "concert", "basePrice": 1500,
        "popularityScore": 96, "totalSeats": 200, "remainingSeats": 24,
        "bookingVelocityPerHour": 9.5, "hoursToShow": 8,
    }).json()
    assert res["requiresOrganizerApproval"] is True
    assert res["recommendedPrice"] > 1500
    assert res["demandClassification"] in ("HIGH", "SURGE")
    assert len(res["priceTrend"]) == 6


def test_context_recommendations():
    res = client.post("/ml/recommendations/rank", json={
        "preferredGenres": ["Sci-Fi", "IMAX"],
        "preferredCity": "Mumbai",
        "events": [
            {"id": "1", "title": "Solaris Drift", "category": "movie", "genres": ["Sci-Fi"], "cities": ["Mumbai"], "rating": 4.8, "popularityScore": 95, "description": "space imax"},
            {"id": "2", "title": "Laugh Riot", "category": "comedy", "genres": ["Comedy"], "cities": ["Delhi"], "rating": 4.2, "popularityScore": 70, "description": "standup jokes"},
        ],
        "limit": 2,
    }).json()
    assert res["recommendations"][0]["eventId"] == "1"
    assert res["coldStart"] is False
