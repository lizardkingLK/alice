import { describe, it, expect, vi } from 'vitest';

const { mockClient } = vi.hoisted(() => {
  process.env.GITHUB_ACTIONS = 'true';
  const mockEq = () => Promise.resolve({ data: [], error: null });
  const mockSelect = () => ({ eq: mockEq });
  const mockFrom = () => ({ select: mockSelect });
  return {
    mockClient: {
      from: mockFrom,
      storage: {
        listBuckets: () => Promise.resolve({ data: [], error: null }),
        createBucket: () => Promise.resolve({ data: null, error: null }),
        from: () => ({
          upload: () => Promise.resolve({ error: null }),
          download: () =>
            Promise.resolve({ data: null, error: { status: 404 } }),
          remove: () => Promise.resolve({ error: null }),
        }),
      },
    },
  };
});

vi.mock('../../src/lib/supabase', () => ({
  createClient: () => mockClient,
  supabase: mockClient,
}));

vi.mock('../../src/lib/file-helpers', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/lib/file-helpers')>();
  return {
    ...actual,
    uploadToStorage: vi
      .fn()
      .mockResolvedValue({ path: 'chat-history/mock.md' }),
    downloadStorageObject: vi.fn().mockResolvedValue(null),
    removeStorageObjects: vi.fn().mockResolvedValue(undefined),
    createSignedStorageUrl: vi
      .fn()
      .mockResolvedValue('https://r2.example/signed-url'),
    createSignedStorageUploadUrl: vi.fn().mockResolvedValue({
      signedUrl: 'https://r2.example/signed-upload',
      path: 'chat-attachments/mock',
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
    }),
    storageObjectExists: vi.fn().mockResolvedValue(true),
    storageObjectExistsStrict: vi.fn().mockResolvedValue(true),
  };
});

vi.mock('../../src/lib/prisma', () => ({
  prisma: {
    work_items: {
      findMany: vi.fn(),
      deleteMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

import {
  ChatRoles,
  ChatTurnRoles,
  ChatAttachmentFileTypeEnum,
  WorkItemTypeEnum,
  buildDefaultProjectTypeDefs,
  createProjectWorkItemTypeKey,
} from '@repo/types';
import { prisma } from '../../src/lib/prisma';
import {
  ChatService,
  chatHistoryToMarkdown,
  markdownToChatHistory,
} from '../../src/routes/api/chat/chat.service';
import {
  parseDelimitedWorkItemDocument,
  parseMarkdownTableWorkItemDocument,
} from '../../src/routes/api/chat/chat-attachment-parser';
import type {
  StoredChatMessage,
  ToolAction,
} from '../../src/routes/api/chat/chat.route.types';

describe('Chat History Markdown Serialization', () => {
  it('should serialize and deserialize chat history losslessly', () => {
    const conversationId = 'test-conversation-id';
    const messages: StoredChatMessage[] = [
      {
        id: 'msg-1',
        role: ChatRoles.User,
        content: 'Hello, bot!',
      },
      {
        id: 'msg-2',
        role: ChatRoles.Assistant,
        content: 'Hello user, how can I assist you?',
        actions: [
          {
            type: 'create_project',
            entity: { id: 'proj-1', name: 'Project One', key: 'PROJ1' },
          },
        ],
      },
    ];

    const md = chatHistoryToMarkdown(conversationId, messages);
    expect(md).toContain(
      '# Chat History for Conversation: test-conversation-id'
    );
    expect(md).toContain('<!-- JSON_HISTORY_DATA_START');
    expect(md).toContain('JSON_HISTORY_DATA_END -->');

    const parsed = markdownToChatHistory(md);
    expect(parsed).toEqual(messages);
    expect(parsed).toHaveLength(2);
    const secondMsg = parsed[1];
    expect(secondMsg).toBeDefined();
    expect(secondMsg?.actions).toBeDefined();
    expect(secondMsg?.actions?.[0]?.type).toBe('create_project');
  });

  it('should serialize messages with attachments and format them in markdown', () => {
    const conversationId = 'conv-with-attachments';
    const messages: StoredChatMessage[] = [
      {
        id: 'msg-1',
        role: ChatRoles.User,
        content: 'Please import these items',
        attachments: [
          {
            id: 'att-1',
            fileName: 'tasks.json',
            fileSize: 2048,
            mimeType: 'application/json',
            storagePath: 'chat-attachments/user-1/tasks.json',
            url: 'https://storage.example.com/file.json',
            fileType: ChatAttachmentFileTypeEnum.Json,
          },
        ],
      },
    ];

    const md = chatHistoryToMarkdown(conversationId, messages);
    expect(md).toContain('*Attached Files:*');
    expect(md).toContain('[tasks.json](https://storage.example.com/file.json)');

    const parsed = markdownToChatHistory(md);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.attachments).toHaveLength(1);
    expect(parsed[0]?.attachments?.[0]?.fileName).toBe('tasks.json');
  });

  it('should return empty array on invalid or missing metadata', () => {
    const invalidMd = '# Not a real chat history markdown';
    const parsed = markdownToChatHistory(invalidMd);
    expect(parsed).toEqual([]);
  });
});

describe('ChatService tool authorization', () => {
  function createToolService(options: {
    accessibleProjectIds: string[];
    listSprintsByProject?: ReturnType<typeof vi.fn>;
    inspectAndDeduplicate?: ReturnType<typeof vi.fn>;
    createWorkItem?: ReturnType<typeof vi.fn>;
  }) {
    return new ChatService({
      chat: {
        listSprintsByProject: options.listSprintsByProject ?? vi.fn(),
      } as never,
      deduplicationAgent: {
        inspectAndDeduplicate: options.inspectAndDeduplicate ?? vi.fn(),
      } as never,
      projectsRepository: {
        listAccessibleProjectIds: vi
          .fn()
          .mockResolvedValue(options.accessibleProjectIds),
        findById: vi.fn().mockResolvedValue({
          id: 'project-allowed',
          key: 'ALICE',
          name: 'Alice',
          workflow_config: {
            work_item_types: buildDefaultProjectTypeDefs(),
          },
        }),
      } as never,
      workItemService: {
        createWorkItem: options.createWorkItem ?? vi.fn(),
      } as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });
  }

  it('allows an authorized user to list sprints in an accessible project', async () => {
    const listSprintsByProject = vi.fn().mockResolvedValue([
      {
        id: 'sprint-1',
        name: 'Sprint 1',
        status: 'active',
        start_date: null,
        end_date: null,
      },
    ]);
    const service = createToolService({
      accessibleProjectIds: ['project-allowed'],
      listSprintsByProject,
    });

    const [response] = await service.processFunctionCalls(
      'trusted-user',
      [
        {
          functionCall: {
            name: 'list_sprints',
            args: { projectId: 'project-allowed' },
          },
        },
      ],
      []
    );

    expect(listSprintsByProject).toHaveBeenCalledWith('project-allowed');
    expect(response?.functionResponse?.response.result).toEqual([
      expect.objectContaining({ id: 'sprint-1' }),
    ]);
  });

  it('denies sprint reads outside the authenticated user projects', async () => {
    const listSprintsByProject = vi.fn();
    const service = createToolService({
      accessibleProjectIds: ['project-allowed'],
      listSprintsByProject,
    });

    const [response] = await service.processFunctionCalls(
      'trusted-user',
      [
        {
          functionCall: {
            name: 'list_sprints',
            args: { projectId: 'project-private' },
          },
        },
      ],
      []
    );

    expect(response?.functionResponse?.response.result).toEqual({
      error: "You're not a member of this project.",
    });
    expect(listSprintsByProject).not.toHaveBeenCalled();
  });

  it('returns the project work-item type catalog for create guidance', async () => {
    const customKey = createProjectWorkItemTypeKey();
    const typeDefs = [
      ...buildDefaultProjectTypeDefs(['Epic', 'Story', 'Task']),
      {
        key: customKey,
        name: 'Initiative',
        icon: 'trophy',
        color: '#123456',
        level: 3,
      },
    ];
    const findById = vi.fn().mockResolvedValue({
      id: 'project-allowed',
      key: 'ALICE',
      name: 'Alice',
      workflow_config: { work_item_types: typeDefs },
    });
    const service = new ChatService({
      chat: {} as never,
      projectsRepository: {
        listAccessibleProjectIds: vi
          .fn()
          .mockResolvedValue(['project-allowed']),
        findById,
      } as never,
      workItemService: { createWorkItem: vi.fn() } as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });

    const [response] = await service.processFunctionCalls(
      'trusted-user',
      [
        {
          functionCall: {
            name: 'get_project_work_item_types',
            args: { projectId: 'project-allowed' },
          },
        },
      ],
      []
    );

    expect(response?.functionResponse?.response.result).toEqual(
      expect.objectContaining({
        projectId: 'project-allowed',
        types: expect.arrayContaining([
          expect.objectContaining({ key: customKey, name: 'Initiative' }),
          expect.objectContaining({ key: 'Task', name: 'Task' }),
        ]),
        defaultTypeKey: 'Task',
      })
    );
  });

  it('maps create_work_item type through the project catalog by name', async () => {
    const customKey = createProjectWorkItemTypeKey();
    const typeDefs = [
      ...buildDefaultProjectTypeDefs(['Epic', 'Story', 'Task']),
      {
        key: customKey,
        name: 'Initiative',
        icon: 'trophy',
        level: 3,
      },
    ];
    const createWorkItem = vi.fn().mockResolvedValue({
      id: 'wi-created',
      work_item_number: 13,
      work_item_key: 'ALICE-13',
      title: 'Kickoff',
    });
    const service = new ChatService({
      chat: {} as never,
      projectsRepository: {
        listAccessibleProjectIds: vi
          .fn()
          .mockResolvedValue(['project-allowed']),
        findById: vi.fn().mockResolvedValue({
          id: 'project-allowed',
          key: 'ALICE',
          name: 'Alice',
          workflow_config: { work_item_types: typeDefs },
        }),
      } as never,
      workItemService: { createWorkItem } as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });

    const toolActionsPerformed: ToolAction[] = [];
    await service.processFunctionCalls(
      'trusted-user',
      [
        {
          functionCall: {
            name: 'create_work_item',
            args: {
              title: 'Kickoff',
              projectId: 'project-allowed',
              type: 'Initiative',
              priority: 'medium',
            },
          },
        },
      ],
      toolActionsPerformed
    );

    expect(createWorkItem).toHaveBeenCalledWith(
      'trusted-user',
      expect.objectContaining({
        title: 'Kickoff',
        project_id: 'project-allowed',
        type: customKey,
      })
    );
    expect(toolActionsPerformed).toContainEqual(
      expect.objectContaining({
        type: 'create_work_item',
        entity: expect.objectContaining({
          key: 'ALICE-13',
          type: customKey,
          typeName: 'Initiative',
        }),
      })
    );
  });

  it('loads active sprint context only for accessible project ids', async () => {
    const listUsersSnapshot = vi.fn().mockResolvedValue([]);
    const listActiveSprintsSnapshot = vi.fn().mockResolvedValue([]);
    const service = new ChatService({
      chat: { listUsersSnapshot, listActiveSprintsSnapshot } as never,
      projectsRepository: {} as never,
      workItemService: {} as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });

    await service.loadWorkspaceContext(['project-allowed']);

    expect(listActiveSprintsSnapshot).toHaveBeenCalledWith(['project-allowed']);
  });

  it('allows duplicate checks only after project access succeeds', async () => {
    const report = { totalCount: 0, items: [] };
    const inspectAndDeduplicate = vi.fn().mockResolvedValue(report);
    const service = createToolService({
      accessibleProjectIds: ['project-allowed'],
      inspectAndDeduplicate,
    });

    const [response] = await service.processFunctionCalls(
      'trusted-user',
      [
        {
          functionCall: {
            name: 'check_work_item_duplicates',
            args: { projectId: 'project-allowed', items: [] },
          },
        },
      ],
      []
    );

    expect(inspectAndDeduplicate).toHaveBeenCalledWith('project-allowed', []);
    expect(response?.functionResponse?.response.result).toBe(report);
  });

  it('denies duplicate reads outside the authenticated user projects', async () => {
    const inspectAndDeduplicate = vi.fn();
    const service = createToolService({
      accessibleProjectIds: [],
      inspectAndDeduplicate,
    });

    const [response] = await service.processFunctionCalls(
      'trusted-user',
      [
        {
          functionCall: {
            name: 'check_work_item_duplicates',
            args: { projectId: 'project-private', items: [] },
          },
        },
      ],
      []
    );

    expect(response?.functionResponse?.response.result).toEqual({
      error: "You're not a member of this project.",
    });
    expect(inspectAndDeduplicate).not.toHaveBeenCalled();
  });

  it('denies batch-import reads and writes before processing an inaccessible project', async () => {
    const createWorkItem = vi.fn();
    const service = createToolService({
      accessibleProjectIds: [],
      createWorkItem,
    });
    vi.mocked(prisma.work_items.findMany).mockClear();
    vi.mocked(prisma.work_items.update).mockClear();

    const [response] = await service.processFunctionCalls(
      'trusted-user',
      [
        {
          functionCall: {
            name: 'batch_import_work_items',
            args: {
              projectId: 'project-private',
              items: [
                {
                  temporaryIdentifier: 'private-1',
                  title: 'Private item',
                  type: WorkItemTypeEnum.Task,
                },
              ],
            },
          },
        },
      ],
      []
    );

    expect(response?.functionResponse?.response.result).toEqual({
      error: "You're not a member of this project.",
    });
    expect(prisma.work_items.findMany).not.toHaveBeenCalled();
    expect(prisma.work_items.update).not.toHaveBeenCalled();
    expect(createWorkItem).not.toHaveBeenCalled();
  });
});

describe('ChatService tool-call orchestration', () => {
  function createOrchestrationHarness() {
    const listProjectsForActor = vi.fn().mockResolvedValue({
      userRole: 'member',
      permissions: ['read'],
      totalCount: 1,
      projects: [
        {
          id: 'project-allowed',
          name: 'Allowed project',
          key: 'ALLOW',
          description: null,
          status: 'active',
        },
      ],
    });
    const listUsersSnapshot = vi
      .fn()
      .mockResolvedValue([
        { id: 'user-1', name: 'Alice', email: 'a@test.dev' },
      ]);
    const listActiveSprintsSnapshot = vi.fn().mockResolvedValue([]);
    const listSprintsByProject = vi.fn().mockResolvedValue([
      {
        id: 'sprint-1',
        name: 'Sprint 1',
        status: 'active',
        start_date: null,
        end_date: null,
      },
    ]);

    const service = new ChatService({
      chat: {
        listUsersSnapshot,
        listActiveSprintsSnapshot,
        listSprintsByProject,
      } as never,
      projectsRepository: {
        listAccessibleProjectIds: vi
          .fn()
          .mockResolvedValue(['project-allowed']),
      } as never,
      projectsService: { listProjectsForActor } as never,
      workItemService: {} as never,
      sprintsService: {} as never,
      integrationsService: {} as never,
    });

    return {
      service,
      listProjectsForActor,
      listUsersSnapshot,
      listSprintsByProject,
    };
  }

  const chatModel = {
    integrationId: 'integration-1',
    provider: 'openai',
    model: 'gpt-4o',
    apiKey: 'test-key',
    apiUrl: 'https://api.openai.com/v1/chat/completions',
  };

  it('executes multiple tool rounds once and returns every result with its original id', async () => {
    const {
      service,
      listProjectsForActor,
      listUsersSnapshot,
      listSprintsByProject,
    } = createOrchestrationHarness();
    const observedContents: unknown[] = [];
    const responses = [
      {
        candidates: [
          {
            content: {
              role: ChatTurnRoles.Model,
              parts: [
                {
                  functionCall: {
                    id: 'call-projects',
                    name: 'list_projects',
                    args: {},
                  },
                },
                {
                  functionCall: {
                    id: 'call-users',
                    name: 'list_users',
                    args: {},
                  },
                },
              ],
            },
          },
        ],
      },
      {
        candidates: [
          {
            content: {
              role: ChatTurnRoles.Model,
              parts: [
                {
                  functionCall: {
                    id: 'call-sprints',
                    name: 'list_sprints',
                    args: { projectId: 'project-allowed' },
                  },
                },
              ],
            },
          },
        ],
      },
      {
        candidates: [
          {
            content: {
              role: ChatTurnRoles.Model,
              parts: [{ text: 'All requested data is ready.' }],
            },
          },
        ],
      },
    ];
    let responseIndex = 0;
    const callChatModelSpy = vi
      .spyOn(service, 'callChatModelAPI')
      .mockImplementation(async (_model, contents) => {
        observedContents.push(structuredClone(contents));
        return responses[responseIndex++]!;
      });

    const result = await service.generateChatResponse(
      'trusted-user',
      [{ id: 'message-1', role: ChatRoles.User, content: 'List everything' }],
      chatModel
    );

    expect(result).toEqual({
      responseText: 'All requested data is ready.',
      toolActionsPerformed: [],
    });
    expect(callChatModelSpy).toHaveBeenCalledTimes(3);
    expect(listProjectsForActor).toHaveBeenCalledTimes(2);
    expect(listUsersSnapshot).toHaveBeenCalledTimes(2);
    expect(listSprintsByProject).toHaveBeenCalledTimes(1);

    const expectedFirstRoundToolResults = {
      role: ChatTurnRoles.User,
      parts: [
        {
          functionResponse: {
            id: 'call-projects',
            name: 'list_projects',
            response: {
              result: {
                userRole: 'member',
                permissions: ['read'],
                totalCount: 1,
                projects: [
                  {
                    id: 'project-allowed',
                    name: 'Allowed project',
                    key: 'ALLOW',
                    description: null,
                    status: 'active',
                  },
                ],
              },
            },
          },
        },
        {
          functionResponse: {
            id: 'call-users',
            name: 'list_users',
            response: {
              result: [{ id: 'user-1', name: 'Alice', email: 'a@test.dev' }],
            },
          },
        },
      ],
    };
    const expectedSecondRoundToolResults = {
      role: ChatTurnRoles.User,
      parts: [
        {
          functionResponse: {
            id: 'call-sprints',
            name: 'list_sprints',
            response: {
              result: [
                {
                  id: 'sprint-1',
                  name: 'Sprint 1',
                  status: 'active',
                  start_date: null,
                  end_date: null,
                },
              ],
            },
          },
        },
      ],
    };

    const secondRound = observedContents[1] as Array<unknown>;
    expect(secondRound[0]).toEqual({
      role: ChatTurnRoles.User,
      parts: [{ text: 'List everything' }],
    });
    expect(secondRound[2]).toEqual(expectedFirstRoundToolResults);

    const thirdRound = observedContents[2] as Array<unknown>;
    expect(thirdRound[2]).toEqual(expectedFirstRoundToolResults);
    expect(thirdRound[4]).toEqual(expectedSecondRoundToolResults);
  });

  it('stops after five tool rounds without starting a sixth provider call or tool execution', async () => {
    const { service } = createOrchestrationHarness();
    let providerCall = 0;
    const callChatModelSpy = vi
      .spyOn(service, 'callChatModelAPI')
      .mockImplementation(async () => {
        providerCall += 1;
        return {
          candidates: [
            {
              content: {
                role: ChatTurnRoles.Model,
                parts: [
                  {
                    functionCall: {
                      id: `call-${providerCall}`,
                      name: 'list_users',
                      args: {},
                    },
                  },
                ],
              },
            },
          ],
        };
      });
    const processFunctionCallsSpy = vi
      .spyOn(service, 'processFunctionCalls')
      .mockImplementation(async (_userId, calls) =>
        calls.map((call) => ({
          functionResponse: {
            id: call.functionCall?.id,
            name: call.functionCall?.name ?? 'unknown',
            response: { result: [] },
          },
        }))
      );

    await service.generateChatResponse(
      'trusted-user',
      [{ id: 'message-1', role: ChatRoles.User, content: 'Keep going' }],
      chatModel
    );

    expect(callChatModelSpy).toHaveBeenCalledTimes(5);
    expect(processFunctionCallsSpy).toHaveBeenCalledTimes(5);
    expect(
      processFunctionCallsSpy.mock.calls.flatMap((call) => call[1])
    ).toHaveLength(5);
  });

  it('returns a safe error for an unknown tool while preserving its call id', async () => {
    const { service, listProjectsForActor, listUsersSnapshot } =
      createOrchestrationHarness();
    const actions: ToolAction[] = [];
    const consoleErrorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    try {
      const result = await service.processFunctionCalls(
        'trusted-user',
        [
          {
            functionCall: {
              id: 'call-unknown',
              name: 'delete_everything',
              args: {},
            },
          },
        ],
        actions
      );

      expect(result).toEqual([
        {
          functionResponse: {
            id: 'call-unknown',
            name: 'delete_everything',
            response: {
              result: { error: 'Unknown function: delete_everything' },
            },
          },
        },
      ]);
      expect(actions).toEqual([]);
      expect(listProjectsForActor).not.toHaveBeenCalled();
      expect(listUsersSnapshot).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalledOnce();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

describe('ChatService attachment tool security', () => {
  const attachment = {
    id: 'attachment-1',
    fileName: 'items.json',
    fileSize: 100,
    mimeType: 'application/json',
    storagePath: 'chat-attachments/trusted-user/items.json',
    url: 'https://supabase.co/storage/v1/object/sign/items.json?token=old',
    fileType: ChatAttachmentFileTypeEnum.Json,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };

  function createAttachmentToolService(
    getAttachmentById: ReturnType<typeof vi.fn>
  ) {
    return new ChatService({
      chat: {} as never,
      chatAttachments: { getAttachmentById } as never,
      projectsRepository: {} as never,
      workItemService: {} as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });
  }

  it('reloads an allowed attachment for the authenticated user before fetching', async () => {
    const originalFetch = globalThis.fetch;
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify([{ title: 'Allowed task', type: 'Task' }]))
      );
    globalThis.fetch = fetchMock;
    const getAttachmentById = vi.fn().mockResolvedValue({
      ...attachment,
      url: 'https://supabase.co/storage/v1/object/sign/items.json?token=fresh',
    });
    const service = createAttachmentToolService(getAttachmentById);

    try {
      const [response] = await service.processFunctionCalls(
        'trusted-user',
        [
          {
            functionCall: {
              name: 'parse_work_item_attachment',
              args: { attachmentUrl: attachment.url },
            },
          },
        ],
        [],
        [
          {
            id: 'message-1',
            role: ChatRoles.User,
            content: '',
            attachments: [attachment],
          },
        ]
      );

      expect(getAttachmentById).toHaveBeenCalledWith(
        'trusted-user',
        'attachment-1'
      );
      expect(fetchMock).toHaveBeenCalledWith(
        expect.objectContaining({ origin: 'https://supabase.co' }),
        expect.objectContaining({ redirect: 'error' })
      );
      expect(response?.functionResponse?.response.result).toEqual(
        expect.objectContaining({ totalItemsFound: 1 })
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('rejects a model-supplied URL that is not an attachment in chat history', async () => {
    const originalFetch = globalThis.fetch;
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;
    const getAttachmentById = vi.fn();
    const service = createAttachmentToolService(getAttachmentById);

    try {
      const [response] = await service.processFunctionCalls(
        'trusted-user',
        [
          {
            functionCall: {
              name: 'parse_work_item_attachment',
              args: { attachmentUrl: 'http://127.0.0.1/internal' },
            },
          },
        ],
        [],
        []
      );

      expect(response?.functionResponse?.response.result).toEqual({
        error:
          'attachmentUrl could not be resolved from provided reference or chat history.',
      });
      expect(getAttachmentById).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('Dynamic Fields Schema Generation and Merging', () => {
  it('should generate fields from raw tool call fields', () => {
    const chatService = new ChatService({
      chat: {} as never,
      workItemService: {} as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      projectsRepository: {} as never,
      integrationsService: {} as never,
    });

    const res = chatService.handleGenerateProjectFieldsSchema({
      fields: [
        {
          key: 'securityClassification',
          type: 'string',
          title: 'Security Classification',
          enum: ['Public', 'Internal', 'Confidential', 'Restricted'],
        },
        {
          key: 'complianceTier',
          type: 'string',
          title: 'Compliance Tier',
          enum: ['Tier 1', 'Tier 2', 'Tier 3', 'Tier 4'],
        },
      ],
    }) as { success: boolean; schema: { properties: Record<string, unknown> } };

    expect(res.success).toBe(true);
    expect(res.schema.properties).toHaveProperty('securityClassification');
    expect(res.schema.properties).toHaveProperty('complianceTier');
  });

  it('should preserve and merge existing fields when currentSchema is provided', async () => {
    const chatService = new ChatService({
      chat: {} as never,
      workItemService: {} as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      projectsRepository: {} as never,
      integrationsService: {
        resolveChatModelForChat: vi.fn().mockResolvedValue({}),
      } as never,
    });

    // Mock callChatModelAPI to return 2 new fields
    vi.spyOn(
      chatService as unknown as {
        callChatModelAPI: (
          _model: unknown,
          _messages: unknown
        ) => Promise<unknown>;
      },
      'callChatModelAPI'
    ).mockResolvedValue({
      candidates: [
        {
          content: {
            role: 'model',
            parts: [
              {
                text: JSON.stringify({
                  $schema: 'https://json-schema.org/draft/2020-12/schema',
                  type: 'object',
                  properties: {
                    securityClassification: {
                      type: 'string',
                      title: 'Security Classification',
                      enum: [
                        'Public',
                        'Internal',
                        'Confidential',
                        'Restricted',
                      ],
                    },
                    complianceTier: {
                      type: 'string',
                      title: 'Compliance Tier',
                      enum: ['Tier 1', 'Tier 2', 'Tier 3', 'Tier 4'],
                    },
                  },
                  additionalProperties: true,
                }),
              },
            ],
          },
        },
      ],
    } as never);

    const existingTemplateSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        moscowRating: {
          type: 'string',
          title: 'MoSCoW Rating',
          enum: ['Must Have', 'Should Have', 'Could Have', "Won't Have"],
        },
        acceptanceCriteria: {
          type: 'string',
          title: 'Acceptance Criteria',
          format: 'multiline',
        },
        businessValue: {
          type: 'integer',
          title: 'Business Value',
        },
        releaseNotesIncluded: {
          type: 'boolean',
          title: 'Release Notes Included',
        },
      },
      additionalProperties: true,
    };

    const merged = await chatService.generateProjectFieldsSchema(
      'Security classification and compliance tier',
      existingTemplateSchema
    );

    // Verify that ALL 6 fields are preserved!
    expect(Object.keys(merged.properties || {})).toHaveLength(6);
    expect(merged.properties).toHaveProperty('moscowRating');
    expect(merged.properties).toHaveProperty('acceptanceCriteria');
    expect(merged.properties).toHaveProperty('businessValue');
    expect(merged.properties).toHaveProperty('releaseNotesIncluded');
    expect(merged.properties).toHaveProperty('securityClassification');
    expect(merged.properties).toHaveProperty('complianceTier');
  });
});

describe('ChatService loadChatHistory with Expired Attachments', () => {
  it('automatically refreshes expired signed URLs for attachments in history', async () => {
    const expiredAttachment = {
      id: 'att-expired-1',
      fileName: 'specs.pdf',
      fileSize: 5000,
      mimeType: 'application/pdf',
      storagePath: 'chat-attachments/user-1/specs.pdf',
      url: 'https://storage.example.com/expired-url',
      fileType: ChatAttachmentFileTypeEnum.Other,
      expiresAt: new Date(Date.now() - 3600 * 1000).toISOString(),
    };

    const messages: StoredChatMessage[] = [
      {
        id: 'msg-1',
        role: ChatRoles.User,
        content: 'Check the attached doc',
        attachments: [expiredAttachment],
      },
    ];

    const markdownWithHistory = chatHistoryToMarkdown('conv-1', messages);

    const downloadHistoryMarkdownMock = vi
      .fn()
      .mockResolvedValue(markdownWithHistory);
    const saveChatHistoryMock = vi.fn().mockResolvedValue(undefined);

    const getAttachmentByIdMock = vi.fn().mockResolvedValue({
      ...expiredAttachment,
      url: 'https://storage.example.com/refreshed-url',
      previewUrl: 'https://storage.example.com/refreshed-url',
      downloadUrl: 'https://storage.example.com/refreshed-download-url',
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
    });

    const chatService = new ChatService({
      chat: {
        downloadHistoryMarkdown: downloadHistoryMarkdownMock,
        uploadHistoryMarkdown: saveChatHistoryMock,
      } as never,
      chatAttachments: {
        getAttachmentById: getAttachmentByIdMock,
      } as never,
      workItemService: {} as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      projectsRepository: {} as never,
      integrationsService: {} as never,
    });

    const loaded = await chatService.loadChatHistory('user-1', 'conv-1');

    expect(getAttachmentByIdMock).toHaveBeenCalledWith(
      'user-1',
      'att-expired-1'
    );
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.attachments?.[0]?.url).toBe(
      'https://storage.example.com/refreshed-url'
    );
    expect(
      new Date(loaded[0]?.attachments?.[0]?.expiresAt || 0).getTime()
    ).toBeGreaterThan(Date.now());
  });
});

describe('ChatService batch_import_work_items', () => {
  const mockProjectsRepo = {
    listAccessibleProjectIds: vi.fn().mockResolvedValue(['proj-1']),
    findById: vi
      .fn()
      .mockResolvedValue({ id: 'proj-1', key: 'ALICE', name: 'Alice Project' }),
    listAll: vi
      .fn()
      .mockResolvedValue([
        { id: 'proj-1', key: 'ALICE', name: 'Alice Project' },
      ]),
  };

  it('fails atomically before DB creation when hierarchy has children under Issue and skipInvalidHierarchy is false', async () => {
    vi.mocked(prisma.work_items.findMany).mockResolvedValue([]);
    const createWorkItemMock = vi.fn();

    const chatService = new ChatService({
      chat: {} as never,
      projectsRepository: mockProjectsRepo as never,
      workItemService: { createWorkItem: createWorkItemMock } as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });

    const items = [
      {
        temporaryIdentifier: 'item-bug-1',
        title: 'Fix Profile Bug',
        type: WorkItemTypeEnum.Bug,
        children: [
          {
            temporaryIdentifier: 'item-task-1',
            title: 'Subtask under bug',
            type: WorkItemTypeEnum.Task,
          },
        ],
      },
    ];

    const toolActionsPerformed: ToolAction[] = [];
    const parts = await chatService.processFunctionCalls(
      'user-1',
      [
        {
          functionCall: {
            name: 'batch_import_work_items',
            args: {
              projectId: 'proj-1',
              items,
              skipInvalidHierarchy: false,
            },
          },
        },
      ],
      toolActionsPerformed
    );

    const result = parts[0]?.functionResponse?.response?.result as {
      error?: string;
    };
    expect(result.error).toBeDefined();
    expect(result.error).toContain('Parent of type Bug cannot have subtasks');
    expect(result.error).toContain('no work items were created');
    expect(createWorkItemMock).not.toHaveBeenCalled();
    expect(toolActionsPerformed).toHaveLength(0);
  });

  it('imports valid items and skips invalid subtasks when skipInvalidHierarchy is true', async () => {
    let createdCounter = 0;
    const createWorkItemMock = vi.fn().mockImplementation((_userId, body) => {
      createdCounter++;
      return Promise.resolve({
        id: `created-uuid-${createdCounter}`,
        title: body.title,
        key: 'ALICE-1',
      });
    });

    const chatService = new ChatService({
      chat: {} as never,
      projectsRepository: mockProjectsRepo as never,
      workItemService: { createWorkItem: createWorkItemMock } as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });

    const items = [
      {
        temporaryIdentifier: 'epic-1',
        title: 'Notification System',
        type: WorkItemTypeEnum.Epic,
      },
      {
        temporaryIdentifier: 'bug-1',
        title: 'Fix Login Crash',
        type: WorkItemTypeEnum.Bug,
        children: [
          {
            temporaryIdentifier: 'task-1',
            title: 'Subtask under bug',
            type: WorkItemTypeEnum.Task,
          },
        ],
      },
    ];

    const toolActionsPerformed: ToolAction[] = [];
    const parts = await chatService.processFunctionCalls(
      'user-1',
      [
        {
          functionCall: {
            name: 'batch_import_work_items',
            args: {
              projectId: 'proj-1',
              items,
              skipInvalidHierarchy: true,
            },
          },
        },
      ],
      toolActionsPerformed
    );

    const result = parts[0]?.functionResponse?.response?.result as {
      importedCount: number;
      skippedCount: number;
      skippedItems: Array<{ title: string; reason: string }>;
    };

    expect(result.importedCount).toBe(2);
    expect(result.skippedCount).toBe(1);
    expect(result.skippedItems[0]?.title).toBe('Subtask under bug');
    expect(result.skippedItems[0]?.reason).toContain(
      'Parent of type Bug cannot have subtasks'
    );
    expect(toolActionsPerformed).toHaveLength(2);
    expect(
      toolActionsPerformed.map((action) =>
        'title' in action.entity ? action.entity.title : undefined
      )
    ).toEqual(['Notification System', 'Fix Login Crash']);
  });

  it('performs atomic rollback and cleans up created items when an error occurs midway', async () => {
    vi.mocked(prisma.work_items.findMany).mockResolvedValue([]);
    vi.mocked(prisma.work_items.deleteMany).mockResolvedValue({ count: 1 });

    const createWorkItemMock = vi
      .fn()
      .mockResolvedValueOnce({ id: 'created-item-1', title: 'First Task' })
      .mockRejectedValueOnce(new Error('Unexpected database failure'));

    const chatService = new ChatService({
      chat: {} as never,
      projectsRepository: mockProjectsRepo as never,
      workItemService: { createWorkItem: createWorkItemMock } as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });

    const items = [
      {
        temporaryIdentifier: 't-1',
        title: 'First Task',
        type: WorkItemTypeEnum.Task,
      },
      {
        temporaryIdentifier: 't-2',
        title: 'Second Task',
        type: WorkItemTypeEnum.Task,
      },
    ];

    const toolActionsPerformed: ToolAction[] = [];
    const parts = await chatService.processFunctionCalls(
      'user-1',
      [
        {
          functionCall: {
            name: 'batch_import_work_items',
            args: { projectId: 'proj-1', items },
          },
        },
      ],
      toolActionsPerformed
    );

    const result = parts[0]?.functionResponse?.response?.result as {
      error?: string;
    };
    expect(result.error).toBeDefined();
    expect(result.error).toContain('Unexpected database failure');
    expect(result.error).toContain('All changes were rolled back');

    // Verify rollback called deleteMany with the id of the first created item
    expect(prisma.work_items.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['created-item-1'] } },
    });
    // Verify toolActionsPerformed was reverted back to empty
    expect(toolActionsPerformed).toHaveLength(0);
  });

  it('updates existing items and their hierarchy without creating duplicates on file update', async () => {
    vi.mocked(prisma.work_items.findMany).mockResolvedValue([
      {
        id: 'existing-story-id',
        title: 'Design UI',
        pm_external: { vendor: 'jira', issue_key: 'ALICE-001' },
        type: WorkItemTypeEnum.Story,
        status: 'New',
        parent_id: 'old-epic-id',
        priority: 'low',
      } as never,
      {
        id: 'new-parent-feature-id',
        title: 'Feature Container',
        pm_external: { vendor: 'jira', issue_key: 'ALICE-002' },
        type: WorkItemTypeEnum.Feature,
        status: 'New',
        parent_id: null,
        priority: 'medium',
      } as never,
    ]);
    vi.mocked(prisma.work_items.update).mockResolvedValue({} as never);

    const createWorkItemMock = vi.fn();
    const chatService = new ChatService({
      chat: {} as never,
      projectsRepository: mockProjectsRepo as never,
      workItemService: { createWorkItem: createWorkItemMock } as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });

    const items = [
      {
        temporaryIdentifier: 'new-parent-feature-id',
        title: 'Feature Container',
        type: WorkItemTypeEnum.Feature,
        children: [
          {
            temporaryIdentifier: 'existing-story-id',
            title: 'Design UI',
            type: WorkItemTypeEnum.Story,
            priority: 'high',
          },
        ],
      },
    ];

    const toolActionsPerformed: ToolAction[] = [];
    const parts = await chatService.processFunctionCalls(
      'user-1',
      [
        {
          functionCall: {
            name: 'batch_import_work_items',
            args: {
              projectId: 'proj-1',
              items,
              updateExisting: true,
            },
          },
        },
      ],
      toolActionsPerformed
    );

    const result = parts[0]?.functionResponse?.response?.result as {
      updatedCount: number;
      createdCount: number;
      updatedItems: Array<{ id: string; key: string; title: string }>;
    };

    expect(result.createdCount).toBe(0);
    expect(result.updatedCount).toBe(2);
    expect(createWorkItemMock).not.toHaveBeenCalled();
    expect(prisma.work_items.update).toHaveBeenCalled();
    expect(toolActionsPerformed).toHaveLength(2);
    expect(toolActionsPerformed[0]?.type).toBe('update_work_item');
    expect(toolActionsPerformed[1]?.type).toBe('update_work_item');
  });

  it('identifies omitted items and retains them in the backlog without deleting via chat', async () => {
    vi.mocked(prisma.work_items.findMany).mockResolvedValue([
      {
        id: 'item-to-keep',
        work_item_number: 1,
        title: 'Keep Item',
        pm_external: { vendor: 'jira', issue_key: 'ALICE-1' },
        type: WorkItemTypeEnum.Story,
        status: 'New',
        parent_id: null,
        priority: 'medium',
      } as never,
      {
        id: 'item-to-remove',
        work_item_number: 2,
        title: 'Omitted Item',
        pm_external: { vendor: 'jira', issue_key: 'ALICE-2' },
        type: WorkItemTypeEnum.Story,
        status: 'New',
        parent_id: null,
        priority: 'medium',
      } as never,
    ]);
    vi.mocked(prisma.work_items.update).mockResolvedValue({} as never);

    const chatService = new ChatService({
      chat: {} as never,
      projectsRepository: mockProjectsRepo as never,
      workItemService: { createWorkItem: vi.fn() } as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });

    const items = [
      {
        temporaryIdentifier: 'item-to-keep',
        title: 'Keep Item',
        type: WorkItemTypeEnum.Story,
      },
    ];

    const toolActionsPerformed: ToolAction[] = [];
    const parts = await chatService.processFunctionCalls(
      'user-1',
      [
        {
          functionCall: {
            name: 'batch_import_work_items',
            args: {
              projectId: 'proj-1',
              items,
              updateExisting: true,
            },
          },
        },
      ],
      toolActionsPerformed
    );

    const result = parts[0]?.functionResponse?.response?.result as {
      updatedCount: number;
      omittedCount: number;
      omittedItems: Array<{ id: string; key: string; title: string }>;
      omittedNotice?: string;
    };

    expect(result.updatedCount).toBe(1);
    expect(result.omittedCount).toBe(1);
    expect(result.omittedItems[0]?.title).toBe('Omitted Item');
    expect(result.omittedItems[0]?.key).toMatch(/-2$/);
    expect(result.omittedItems[0]?.key).not.toContain('ITEM');
    expect(result.omittedNotice).toContain(
      'Deletion of work items is not allowed via Alice chat'
    );
    expect(prisma.work_items.updateMany).not.toHaveBeenCalled();
    expect(toolActionsPerformed).not.toContainEqual(
      expect.objectContaining({
        type: 'delete_work_item',
      })
    );
  });

  it('updates hierarchy when parent changes in updated items during batch import', async () => {
    vi.mocked(prisma.work_items.findMany).mockResolvedValue([
      {
        id: 'parent-1',
        title: 'Parent Epic',
        pm_external: { vendor: 'jira', issue_key: 'ALICE-1' },
        type: WorkItemTypeEnum.Epic,
        status: 'New',
        parent_id: null,
        priority: 'medium',
      } as never,
      {
        id: 'child-1',
        title: 'Child Task',
        pm_external: { vendor: 'jira', issue_key: 'ALICE-2' },
        type: WorkItemTypeEnum.Task,
        status: 'New',
        parent_id: null,
        priority: 'medium',
      } as never,
    ]);
    vi.mocked(prisma.work_items.update).mockResolvedValue({} as never);

    const chatService = new ChatService({
      chat: {} as never,
      projectsRepository: mockProjectsRepo as never,
      workItemService: { createWorkItem: vi.fn() } as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });

    const items = [
      {
        temporaryIdentifier: 'epic-1',
        title: 'Parent Epic',
        jiraIssueKey: 'ALICE-1',
        type: WorkItemTypeEnum.Epic,
      },
      {
        temporaryIdentifier: 'task-1',
        title: 'Child Task',
        jiraIssueKey: 'ALICE-2',
        type: WorkItemTypeEnum.Task,
        parentReference: 'Parent Epic',
      },
    ];

    const toolActionsPerformed: ToolAction[] = [];
    const parts = await chatService.processFunctionCalls(
      'user-1',
      [
        {
          functionCall: {
            name: 'batch_import_work_items',
            args: {
              projectId: 'proj-1',
              items,
              updateExisting: true,
            },
          },
        },
      ],
      toolActionsPerformed
    );

    const result = parts[0]?.functionResponse?.response?.result as {
      updatedCount: number;
      hierarchyUpdatedCount: number;
      hierarchyUpdates: Array<{
        title: string;
        oldParentTitle: string;
        newParentTitle: string;
      }>;
    };

    expect(result.updatedCount).toBe(2);
    expect(result.hierarchyUpdatedCount).toBe(1);
    expect(result.hierarchyUpdates[0]?.title).toBe('Child Task');
    expect(result.hierarchyUpdates[0]?.oldParentTitle).toBe('Root (No parent)');
    expect(result.hierarchyUpdates[0]?.newParentTitle).toBe('Parent Epic');
    expect(prisma.work_items.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'child-1' },
        data: expect.objectContaining({ parent_id: 'parent-1' }),
      })
    );
  });

  it('imports and updates work items with hierarchy and dynamic fields from CSV files', async () => {
    vi.mocked(prisma.work_items.findMany).mockResolvedValue([
      {
        id: 'uuid-epic-1',
        title: 'Core Infrastructure',
        pm_external: { vendor: 'jira', issue_key: 'ALICE-1' },
        type: WorkItemTypeEnum.Epic,
        status: 'In Progress',
        parent_id: null,
        priority: 'medium',
      } as never,
      {
        id: 'uuid-feature-2',
        title: 'Authentication Service',
        pm_external: { vendor: 'jira', issue_key: 'ALICE-2' },
        type: WorkItemTypeEnum.Feature,
        status: 'New',
        parent_id: null,
        priority: 'medium',
      } as never,
    ]);
    vi.mocked(prisma.work_items.update).mockResolvedValue({} as never);

    let createdCounter = 0;
    const createWorkItemMock = vi.fn().mockImplementation((_userId, body) => {
      createdCounter++;
      return Promise.resolve({
        id: `uuid-created-${createdCounter}`,
        title: body.title,
        key: `ALICE-${createdCounter + 2}`,
      });
    });

    const chatService = new ChatService({
      chat: {} as never,
      projectsRepository: mockProjectsRepo as never,
      workItemService: { createWorkItem: createWorkItemMock } as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });

    const csvContent = `Issue key,Type,Title,Parent,Priority,Description,Dept
ALICE-1,Epic,Core Infrastructure,,highest,Updated infra description,Platform
ALICE-2,Feature,Authentication Service,ALICE-1,high,Updated auth description,Security
,Story,Login Endpoint,ALICE-2,medium,Build login handler,Security`;

    const items = parseDelimitedWorkItemDocument(csvContent);
    expect(items).toHaveLength(3);

    const toolActionsPerformed: ToolAction[] = [];
    const parts = await chatService.processFunctionCalls(
      'user-1',
      [
        {
          functionCall: {
            name: 'batch_import_work_items',
            args: {
              projectId: 'proj-1',
              items,
              updateExisting: true,
            },
          },
        },
      ],
      toolActionsPerformed
    );

    const result = parts[0]?.functionResponse?.response?.result as {
      importedCount: number;
      updatedCount: number;
    };

    expect(result.updatedCount).toBe(2);
    expect(result.importedCount).toBe(1);

    // Verify ALICE-2 was updated with parent_id: uuid-epic-1
    expect(prisma.work_items.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'uuid-feature-2' },
        data: expect.objectContaining({
          parent_id: 'uuid-epic-1',
          priority: 'high',
        }),
      })
    );

    // Verify ALICE-3 (new Story) was created with parent_id: uuid-feature-2
    expect(createWorkItemMock).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        title: 'Login Endpoint',
        type: WorkItemTypeEnum.Story,
        parent_id: 'uuid-feature-2',
      })
    );

    expect(toolActionsPerformed).toContainEqual(
      expect.objectContaining({
        type: 'update_work_item',
        entity: expect.objectContaining({ key: 'ALICE-1' }),
      })
    );
    expect(toolActionsPerformed).toContainEqual(
      expect.objectContaining({
        type: 'create_work_item',
        entity: expect.objectContaining({ title: 'Login Endpoint' }),
      })
    );
  });

  it('imports and links work item hierarchy from Markdown tables and text outlines', async () => {
    vi.mocked(prisma.work_items.findMany).mockResolvedValue([]);
    let createdCounter = 0;
    const createWorkItemMock = vi.fn().mockImplementation((_userId, body) => {
      createdCounter++;
      return Promise.resolve({
        id: `created-uuid-${createdCounter}`,
        title: body.title,
        key: `ALICE-${createdCounter}`,
      });
    });

    const chatService = new ChatService({
      chat: {} as never,
      projectsRepository: mockProjectsRepo as never,
      workItemService: { createWorkItem: createWorkItemMock } as never,
      sprintsService: {} as never,
      projectsService: {} as never,
      integrationsService: {} as never,
    });

    const mdTable = `| Type | Title | Priority | Parent | CostCenter |
| --- | --- | --- | --- | --- |
| Epic | Payment Engine | high | | CC-99 |
| Feature | Checkout API | high | Payment Engine | CC-99 |
| Story | Webhook Handler | medium | Checkout API | CC-99 |`;

    const items = parseMarkdownTableWorkItemDocument(mdTable);
    const toolActionsPerformed: ToolAction[] = [];

    await chatService.processFunctionCalls(
      'user-1',
      [
        {
          functionCall: {
            name: 'batch_import_work_items',
            args: {
              projectId: 'proj-1',
              items,
            },
          },
        },
      ],
      toolActionsPerformed
    );

    expect(createWorkItemMock).toHaveBeenCalledTimes(3);
    // Verify first item created without parent
    expect(createWorkItemMock).toHaveBeenNthCalledWith(
      1,
      'user-1',
      expect.objectContaining({
        title: 'Payment Engine',
        type: WorkItemTypeEnum.Epic,
        parent_id: null,
      })
    );
    // Verify second item created with first item's id as parent
    expect(createWorkItemMock).toHaveBeenNthCalledWith(
      2,
      'user-1',
      expect.objectContaining({
        title: 'Checkout API',
        type: WorkItemTypeEnum.Feature,
        parent_id: 'created-uuid-1',
      })
    );
    // Verify third item created with second item's id as parent
    expect(createWorkItemMock).toHaveBeenNthCalledWith(
      3,
      'user-1',
      expect.objectContaining({
        title: 'Webhook Handler',
        type: WorkItemTypeEnum.Story,
        parent_id: 'created-uuid-2',
      })
    );
    expect(toolActionsPerformed).toHaveLength(3);
  });

  describe('list_projects role-based access', () => {
    it('scopes list_projects to accessible projects for Member and returns permissions', async () => {
      const listProjectsForActorMock = vi.fn().mockResolvedValue({
        projects: [
          {
            id: 'proj-allowed',
            name: 'Allowed Project',
            key: 'ALLOW',
            description: 'Visible project',
            status: 'active',
          },
        ],
        totalCount: 1,
        userRole: 'member',
        permissions: {
          role: 'member',
          canCreate: false,
          canManage: false,
          canPurge: false,
        },
      });

      const chatService = new ChatService({
        chat: {} as never,
        projectsRepository: {} as never,
        workItemService: {} as never,
        sprintsService: {} as never,
        projectsService: {
          listProjectsForActor: listProjectsForActorMock,
        } as never,
        integrationsService: {} as never,
      });

      const toolActionsPerformed: ToolAction[] = [];
      const parts = await chatService.processFunctionCalls(
        'member-user-123',
        [
          {
            functionCall: {
              id: 'call_list_projects',
              name: 'list_projects',
              args: {},
            },
          },
        ],
        toolActionsPerformed
      );

      expect(listProjectsForActorMock).toHaveBeenCalledWith('member-user-123');
      expect(parts).toHaveLength(1);
      expect(parts[0]?.functionResponse?.id).toBe('call_list_projects');
      const result = parts[0]?.functionResponse?.response.result as {
        userRole: string;
        permissions: {
          role: string;
          canCreate: boolean;
          canManage: boolean;
          canPurge: boolean;
        };
        totalCount: number;
        projects: Array<{
          id: string;
          name: string;
          key: string;
          description: string;
          status: string;
        }>;
      };
      expect(result.userRole).toBe('member');
      expect(result.permissions).toEqual({
        role: 'member',
        canCreate: false,
        canManage: false,
        canPurge: false,
      });
      expect(result.totalCount).toBe(1);
      expect(result.projects).toEqual([
        {
          id: 'proj-allowed',
          name: 'Allowed Project',
          key: 'ALLOW',
          description: 'Visible project',
          status: 'active',
        },
      ]);
    });

    it('returns all accessible projects and admin permissions for Admin', async () => {
      const listProjectsForActorMock = vi.fn().mockResolvedValue({
        projects: [
          {
            id: 'proj-1',
            name: 'Project One',
            key: 'P1',
            description: null,
            status: 'active',
          },
          {
            id: 'proj-2',
            name: 'Project Two',
            key: 'P2',
            description: 'Two',
            status: 'active',
          },
        ],
        totalCount: 2,
        userRole: 'admin',
        permissions: {
          role: 'admin',
          canCreate: true,
          canManage: true,
          canPurge: true,
        },
      });

      const chatService = new ChatService({
        chat: {} as never,
        projectsRepository: {} as never,
        workItemService: {} as never,
        sprintsService: {} as never,
        projectsService: {
          listProjectsForActor: listProjectsForActorMock,
        } as never,
        integrationsService: {} as never,
      });

      const toolActionsPerformed: ToolAction[] = [];
      const parts = await chatService.processFunctionCalls(
        'admin-user-1',
        [
          {
            functionCall: {
              name: 'list_projects',
              args: {},
            },
          },
        ],
        toolActionsPerformed
      );

      expect(listProjectsForActorMock).toHaveBeenCalledWith('admin-user-1');
      const result = parts[0]?.functionResponse?.response.result as {
        userRole: string;
        permissions: {
          role: string;
          canCreate: boolean;
          canManage: boolean;
          canPurge: boolean;
        };
        totalCount: number;
        projects: Array<unknown>;
      };
      expect(result.userRole).toBe('admin');
      expect(result.permissions.canCreate).toBe(true);
      expect(result.permissions.canManage).toBe(true);
      expect(result.permissions.canPurge).toBe(true);
      expect(result.totalCount).toBe(2);
    });
  });
});
