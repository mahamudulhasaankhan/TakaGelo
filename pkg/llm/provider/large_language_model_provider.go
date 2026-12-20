package provider

import (
	"github.com/mayswind/TakaGelo/pkg/core"
	"github.com/mayswind/TakaGelo/pkg/llm/data"
	"github.com/mayswind/TakaGelo/pkg/settings"
)

// LargeLanguageModelProvider defines the structure of large language model provider
type LargeLanguageModelProvider interface {
	// GetJsonResponse returns the json response from the large language model provider
	GetJsonResponse(c core.Context, uid int64, currentLLMConfig *settings.LLMConfig, request *data.LargeLanguageModelRequest) (*data.LargeLanguageModelTextualResponse, error)
}
