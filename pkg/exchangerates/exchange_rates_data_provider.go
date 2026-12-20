package exchangerates

import (
	"github.com/mayswind/TakaGelo/pkg/core"
	"github.com/mayswind/TakaGelo/pkg/models"
	"github.com/mayswind/TakaGelo/pkg/settings"
)

// ExchangeRatesDataProvider defines the structure of exchange rates data provider
type ExchangeRatesDataProvider interface {
	// GetLatestExchangeRates returns the common response entities
	GetLatestExchangeRates(c core.Context, uid int64, currentConfig *settings.Config) (*models.LatestExchangeRateResponse, error)
}
