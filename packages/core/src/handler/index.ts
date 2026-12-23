import { ErrorBase } from "../error";
import { Result } from "../result";
import { Constructor } from "../types";

/**
 * Represents the execution context passed between handlers in a chain of responsibility.
 *
 * @template TInput - The type of the input data. Defaults to `any`.
 * @template TOutput - The type of the output data. Defaults to `Result<any>`
 *
 */
export abstract class HandlerContext<TInput = any, TOutput extends Result<any> = Result<any>> {
  /**
   * The input payload provided to the chain.
   */
  input: TInput;

  /**
   * The output data produced or modified along the chain.
   */
  output: TOutput;

  constructor(input: TInput, output: TOutput) {
    this.input = input;
    this.output = output;
  }

  /**
   * An shorthand accessor for the error on the output.
   */
  get error(): ErrorBase | undefined {
    return this.output.error;
  }

  set error(err: ErrorBase | undefined) {
    this.output.error = err;
  }
}

/**
 * An abstract base class implementing the Chain of Responsibility design pattern.
 *
 * Handlers can process incoming context, mutate output, flag errors, and forward
 * execution to the next handler in the chain.
 *
 * @template TContext - The context type extending {@link HandlerContext}. Defaults to {@link HandlerContext}.
 *
 * @example
 * Chaining a validation handler and an update handler through a shared context
 * ```ts
 * class OrderContext extends HandlerContext<
 *   { orderId: string; amount: number },
 *   Result<{ status: string }>,
 * > {}
 *
 * class ErrorApp extends ErrorBase {
 *   override name: string = "ErrorApp";
 * }
 *
 * class ValidationHandler extends Handler<OrderContext> {
 *   override async handle(ctx: OrderContext) {
 *     if (ctx.input.amount <= 0) {
 *       ctx.error = new ErrorApp("VALIDATION_ERROR", "Amount must be positive");
 *       return; // Stop chain propagation on error
 *     }
 *     await super.handle(ctx);
 *   }
 * }
 *
 * class ProcessOrderHandler extends Handler<OrderContext> {
 *   override async handle(ctx: OrderContext) {
 *     ctx.output.data.status = "processed";
 *     await super.handle(ctx);
 *   }
 * }
 *
 * const validator = new ValidationHandler();
 * const processor = new ProcessOrderHandler();
 * Handler.connect([validator, processor]);
 *
 * const context = new OrderContext(
 *   { orderId: "ORD-123", amount: 100 },
 *   new Result({ data: { status: "pending" } }),
 * );
 *
 * await validator.handle(context);
 * console.log(context.output.status); // "processed"
 * ```
 *
 * @example
 * Authentication and request logging pipeline
 * ```ts
 * class RequestContext implements HandlerContext<
 *   { token?: string; path: string },
 *   Result<{ authenticated: boolean }>,
 * > {}
 *
 * class ErrorApp extends ErrorBase {
 *   override name: string = "ErrorApp";
 * }
 *
 * class LoggerHandler extends Handler<RequestContext> {
 *   override async handle(ctx: RequestContext) {
 *     console.log(`Incoming request to ${ctx.input.path}`);
 *     await super.handle(ctx);
 *   }
 * }
 *
 * class AuthHandler extends Handler<RequestContext> {
 *   override async handle(ctx: RequestContext) {
 *     if (!ctx.input.token) {
 *       ctx.error = new ErrorApp("UNAUTHORIZED", "Missing authentication token");
 *       return;
 *     }
 *     ctx.output.data.authenticated = true;
 *     await super.handle(ctx);
 *   }
 * }
 *
 * const logger = new LoggerHandler();
 * const auth = new AuthHandler();
 * Handler.connect([logger, auth]);
 *
 * const ctx = new RequestContext(
 *   { path: "/api/dashboard", token: "secret-token" },
 *   new Result({ data: { authenticated: false } }),
 * );
 *
 * await logger.handle(ctx);
 * console.log(ctx.output.authenticated); // true
 * ```
 */
export abstract class Handler<TContext extends HandlerContext = HandlerContext> {
  /**
   * Links a list of handlers sequentially by setting each handler's {@link next} property
   * to the subsequent handler in the array.
   *
   * @param handlers - An array of handlers to connect in sequence.
   */
  static connect(handlers: Handler[]): void {
    for (let i = 0; i < handlers.length - 1; i++) {
      handlers[i].next = handlers[i + 1];
    }
  }

  /**
   * The next handler in the chain of responsibility, or `null` if this handler is the last in the chain.
   */
  next: Handler<TContext> | null = null;

  /**
   * Executes processing for the current handler and delegates execution to the next handler in the chain, if present.
   *
   * @param ctx - The execution context passed along the chain.
   * @returns A promise that resolves when this handler and any subsequent handlers complete.
   */
  async handle(ctx: TContext): Promise<void> {
    await this.next?.handle(ctx);
  }
}

/**
 * A helper class to provide pipeline interface for handlers.
 *
 * @template TContext - The context type extending {@link HandlerContext}.
 */
export class HandlerPipeline<
  TContext extends HandlerContext = HandlerContext,
  TContextClass extends Constructor<TContext> = Constructor<TContext>,
> {
  /**
   * Creates a new handler pipeline. The constructor will connect the handlers in sequence.
   *
   * @param ctxClass - The constructor of the context to be used by the pipeline.
   * @param handlers - An array of handlers to connect in sequence.
   */
  constructor(
    private readonly ctxClass: TContextClass,
    readonly handlers: Handler<TContext>[],
  ) {
    Handler.connect(this.handlers);
  }

  /**
   * Creates a new context with the given inputs.
   *
   * @param inputs - The inputs to the context constructor.
   * @returns A new context with the given inputs.
   */
  newContext(...inputs: ConstructorParameters<TContextClass>): TContext {
    return new this.ctxClass(...inputs);
  }

  /**
   * Executes the pipeline by invoking the first handler in the chain.
   *
   * @param ctx - The execution context passed along the chain.
   * @returns A promise that resolves when this pipeline and any subsequent handlers complete.
   */
  async handle(ctx: TContext): Promise<TContext> {
    await this.handlers[0]?.handle(ctx);
    return ctx;
  }
}
